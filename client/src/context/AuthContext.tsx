import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  getCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
  updateUserProfile,
} from '@/services/auth.service';
import type { LoginPayload, NgoProfile, RegisterPayload, User, UserRole } from '@/types';

interface AuthContextValue {
  user: User | null;
  ngo: NgoProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (payload: { name?: string; phone?: string; address?: string }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function getDashboardPathForRole(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'ngo':
      return '/ngo';
    case 'donor':
    default:
      return '/donor';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ngo, setNgo] = useState<NgoProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await getCurrentUser();
      setUser(data.user);
      setNgo(data.ngo);
    } catch {
      setUser(null);
      setNgo(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (payload: LoginPayload) => {
    const data = await loginUser(payload);
    setUser(data.user);
    setNgo(data.ngo);
    return data.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const data = await registerUser(payload);
    setUser(data.user);
    setNgo(data.ngo);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    setNgo(null);
  }, []);

  const updateProfile = useCallback(
    async (payload: { name?: string; phone?: string; address?: string }) => {
      const data = await updateUserProfile(payload);
      setUser(data.user);
      setNgo(data.ngo);
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        ngo,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
        refreshUser,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
