import { useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Building2,
  ClipboardList,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Tags,
  Truck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { useSocket } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import type { UserRole } from '@/types';

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const ROLE_NAV: Record<UserRole, NavItem[]> = {
  admin: [
    { label: 'Control Tower', to: '/admin', icon: LayoutDashboard, end: true },
    { label: 'Analytics & Reports', to: '/admin/analytics', icon: BarChart3 },
    { label: 'Users & NGOs', to: '/admin/users-ngos', icon: Users },
    { label: 'Donations', to: '/admin/donations', icon: Package },
    { label: 'Categories', to: '/admin/categories', icon: Tags },
    { label: 'Requests & Distributions', to: '/admin/operations', icon: Truck },
    { label: 'AI Assistant & RAG', to: '/admin/ai', icon: Sparkles },
    { label: 'Notifications', to: '/admin/notifications', icon: Bell },
    { label: 'Profile & Settings', to: '/admin/profile', icon: Settings },
  ],
  donor: [
    { label: 'Overview', to: '/donor', icon: LayoutDashboard, end: true },
    { label: 'Analytics & Impact', to: '/donor/analytics', icon: BarChart3 },
    { label: 'My Donations', to: '/donor/donations', icon: HeartHandshake },
    { label: 'AI Assistant & RAG', to: '/donor/ai', icon: Sparkles },
    { label: 'Notifications', to: '/donor/notifications', icon: Bell },
    { label: 'Profile & Settings', to: '/donor/profile', icon: Settings },
  ],
  ngo: [
    { label: 'Overview', to: '/ngo', icon: LayoutDashboard, end: true },
    { label: 'Analytics & Reports', to: '/ngo/analytics', icon: BarChart3 },
    { label: 'Browse Resources', to: '/ngo/resources', icon: Search },
    { label: 'Requests & Distributions', to: '/ngo/distributions', icon: ClipboardList },
    { label: 'AI Assistant & RAG', to: '/ngo/ai', icon: Sparkles },
    { label: 'Notifications', to: '/ngo/notifications', icon: Bell },
    { label: 'NGO Profile', to: '/ngo/profile', icon: Building2 },
  ],
};

interface DashboardLayoutProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function DashboardLayout({ title, subtitle, actions, children }: DashboardLayoutProps) {
  const { user, ngo, logout } = useAuth();
  const { unreadCount, connectionStatus } = useSocket();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!user) return null;

  const navItems = ROLE_NAV[user.role];
  const notificationsPath = `/${user.role}/notifications`;

  const handleLogout = async () => {
    await logout();
    addToast({ variant: 'info', title: 'Signed out successfully' });
    navigate('/login', { replace: true });
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-navy-900 text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <Link to="/" onClick={() => setSidebarOpen(false)}>
          <BrandLogo dark />
        </Link>
        <button
          type="button"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-4 py-4">
        <div className="rounded-xl border border-white/10 bg-navy-800/80 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              {user.role} Portal
            </span>
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-1 truncate text-sm font-semibold text-white">{user.name}</p>
          <p className="truncate text-xs text-slate-400">{user.email}</p>
          {ngo ? (
            <p className="mt-1.5 truncate text-[11px] font-medium text-emerald-300">
              {ngo.organizationName} ({ngo.verificationStatus})
            </p>
          ) : null}
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isNotifications = item.to.endsWith('/notifications');
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {isNotifications && unreadCount > 0 ? (
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold text-white">
                  {unreadCount}
                </span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:bg-red-500/15 hover:text-red-200"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">{SidebarContent}</aside>

      {/* Mobile Sidebar Drawer */}
      {sidebarOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw]">{SidebarContent}</aside>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <h1 className="text-base font-bold text-navy-900 sm:text-lg">{title}</h1>
                {subtitle ? (
                  <p className="hidden text-xs text-slate-500 sm:block">{subtitle}</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span
                className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 sm:inline-flex"
                title={`Real-time status: ${connectionStatus}`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    connectionStatus === 'connected'
                      ? 'bg-emerald-500'
                      : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-slate-400'
                  }`}
                />
                {connectionStatus === 'connected'
                  ? 'Live'
                  : connectionStatus === 'reconnecting'
                    ? 'Reconnecting'
                    : connectionStatus === 'connecting'
                      ? 'Connecting'
                      : 'Offline'}
              </span>
              {actions}
              <Link
                to={notificationsPath}
                className="relative rounded-lg border border-slate-200 bg-white p-2 text-slate-600 transition-colors hover:bg-slate-50 hover:text-navy-900"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </Link>
              <Badge variant="slate" className="hidden uppercase sm:inline-flex">
                {user.role}
              </Badge>
              <Button variant="outline" size="sm" onClick={handleLogout} className="hidden sm:inline-flex">
                <LogOut className="h-4 w-4" />
                Sign Out
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
