import http from 'http';
import { Server, Socket } from 'socket.io';
import { type UserRole } from '../config/constants';
import { env } from '../config/env';
import '../models/Document.model';
import { NGO } from '../models/NGO.model';
import { User } from '../models/User.model';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/jwt';
import { logger } from '../utils/logger';

interface SocketAuthData {
  userId: string;
  role: UserRole;
  email: string;
  ngoId?: string;
  ngoVerified?: boolean;
}

type AuthedSocket = Socket & { data: { auth?: SocketAuthData } };

let ioInstance: Server | null = null;

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

export function initSocketServer(httpServer: http.Server): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.allowedOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  io.use(async (socket: AuthedSocket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const token = cookies[AUTH_COOKIE_NAME];
      if (!token) {
        return next(new Error('Authentication required'));
      }

      let decoded;
      try {
        decoded = verifyAuthToken(token);
      } catch {
        return next(new Error('Invalid or expired session'));
      }

      const user = await User.findById(decoded.sub).select('role email isActive');
      if (!user || !user.isActive) {
        return next(new Error('Account inactive or unavailable'));
      }

      const authData: SocketAuthData = {
        userId: user._id.toString(),
        role: user.role,
        email: user.email,
      };

      if (user.role === 'ngo') {
        const ngo = await NGO.findOne({ user: user._id }).select('verificationStatus');
        if (ngo) {
          authData.ngoId = ngo._id.toString();
          authData.ngoVerified = ngo.verificationStatus === 'verified';
        }
      }

      socket.data.auth = authData;
      next();
    } catch {
      next(new Error('Socket authentication failed'));
    }
  });

  io.on('connection', (socket: AuthedSocket) => {
    const auth = socket.data.auth;
    if (!auth) {
      socket.disconnect(true);
      return;
    }

    // Server-controlled room subscriptions only
    void socket.join(`user:${auth.userId}`);
    void socket.join(`role:${auth.role}`);

    if (auth.role === 'ngo' && auth.ngoId) {
      void socket.join(`ngo:${auth.ngoId}`);
      if (auth.ngoVerified) {
        void socket.join('ngo:verified');
      }
    }

    socket.emit('socket:ready', {
      userId: auth.userId,
      role: auth.role,
      ngoVerified: auth.ngoVerified ?? false,
    });

    // Reject client-initiated arbitrary room subscriptions
    socket.on('join:room', () => {
      socket.emit('socket:error', {
        message: 'Manual room subscriptions are not permitted',
      });
    });

    socket.on('disconnect', (reason) => {
      logger.debug('Socket disconnected', {
        userId: auth.userId,
        role: auth.role,
        reason,
      });
    });
  });

  ioInstance = io;
  return io;
}

export function getSocketServer(): Server | null {
  return ioInstance;
}

export function closeSocketServer(): void {
  if (ioInstance) {
    ioInstance.close();
    ioInstance = null;
  }
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  ioInstance?.to(`user:${userId}`).emit(event, payload);
}

export function emitToAdmins(event: string, payload: unknown): void {
  ioInstance?.to('role:admin').emit(event, payload);
}

export function emitToVerifiedNgos(event: string, payload: unknown): void {
  ioInstance?.to('ngo:verified').emit(event, payload);
}

export function emitToNgo(ngoId: string, event: string, payload: unknown): void {
  ioInstance?.to(`ngo:${ngoId}`).emit(event, payload);
}
