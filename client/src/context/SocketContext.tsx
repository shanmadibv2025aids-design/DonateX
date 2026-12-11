import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { fetchNotifications } from '@/services/dashboard.service';
import type { NotificationItem } from '@/types';

export type SocketConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting';

type EventCallback = (payload: unknown) => void;

interface SocketContextValue {
  connectionStatus: SocketConnectionStatus;
  unreadCount: number;
  setUnreadCount: React.Dispatch<React.SetStateAction<number>>;
  syncUnreadCount: () => Promise<void>;
  subscribe: (event: string, callback: EventCallback) => () => void;
}

const SocketContext = createContext<SocketContextValue | undefined>(undefined);

const TRACKED_EVENTS = [
  'notification:new',
  'donation:updated',
  'request:updated',
  'distribution:updated',
  'activity:new',
  'ngo:verification_updated',
] as const;

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user, refreshUser } = useAuth();
  const { addToast } = useToast();

  const [connectionStatus, setConnectionStatus] =
    useState<SocketConnectionStatus>('disconnected');
  const [unreadCount, setUnreadCount] = useState(0);

  const socketRef = useRef<Socket | null>(null);
  const subscribersRef = useRef<Map<string, Set<EventCallback>>>(new Map());

  const syncUnreadCount = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    try {
      const data = await fetchNotifications();
      setUnreadCount(data.unreadCount);
    } catch {
      // Ignore transient network errors during background sync
    }
  }, [user]);

  useEffect(() => {
    void syncUnreadCount();
  }, [syncUnreadCount]);

  const dispatchEvent = useCallback((event: string, payload: unknown) => {
    const callbacks = subscribersRef.current.get(event);
    if (!callbacks) return;
    callbacks.forEach((cb) => cb(payload));
  }, []);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnectionStatus('disconnected');
      return;
    }

    const socketUrl = import.meta.env.VITE_SOCKET_URL || undefined;
    setConnectionStatus('connecting');

    const socket = io(socketUrl, {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      setConnectionStatus('connected');
    });

    socket.on('disconnect', () => {
      setConnectionStatus('disconnected');
    });

    socket.io.on('reconnect_attempt', () => {
      setConnectionStatus('reconnecting');
    });

    socket.io.on('reconnect', () => {
      setConnectionStatus('connected');
      void syncUnreadCount();
    });

    socket.on('connect_error', () => {
      setConnectionStatus('disconnected');
    });

    socket.on('notification:new', (notif: NotificationItem) => {
      setUnreadCount((prev) => prev + 1);
      addToast({
        variant: notif.type === 'warning' ? 'error' : notif.type === 'success' ? 'success' : 'info',
        title: notif.title,
        description: notif.message,
      });
      dispatchEvent('notification:new', notif);
    });

    socket.on('ngo:verification_updated', (payload: unknown) => {
      void refreshUser();
      dispatchEvent('ngo:verification_updated', payload);
    });

    for (const evt of TRACKED_EVENTS) {
      if (evt === 'notification:new' || evt === 'ngo:verification_updated') continue;
      socket.on(evt, (payload: unknown) => {
        dispatchEvent(evt, payload);
      });
    }

    return () => {
      socket.removeAllListeners();
      socket.io.off('reconnect_attempt');
      socket.io.off('reconnect');
      socket.disconnect();
      socketRef.current = null;
      setConnectionStatus('disconnected');
    };
  }, [user, addToast, dispatchEvent, refreshUser, syncUnreadCount]);

  const subscribe = useCallback((event: string, callback: EventCallback) => {
    let set = subscribersRef.current.get(event);
    if (!set) {
      set = new Set();
      subscribersRef.current.set(event, set);
    }
    set.add(callback);

    return () => {
      const existing = subscribersRef.current.get(event);
      if (existing) {
        existing.delete(callback);
      }
    };
  }, []);

  return (
    <SocketContext.Provider
      value={{
        connectionStatus,
        unreadCount,
        setUnreadCount,
        syncUnreadCount,
        subscribe,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used within SocketProvider');
  }
  return ctx;
}

export function useSocketEvent(event: string, handler: EventCallback) {
  const { subscribe } = useSocket();
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    return subscribe(event, (payload) => handlerRef.current(payload));
  }, [event, subscribe]);
}
