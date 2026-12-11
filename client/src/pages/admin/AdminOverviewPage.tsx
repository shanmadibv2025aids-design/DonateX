import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  Package,
  Sparkles,
  Truck,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocketEvent } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  fetchAdminDashboard,
  reviewAdminDonation,
  verifyAdminNgo,
} from '@/services/dashboard.service';
import type { ActivityLogItem, AdminDashboardData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function AdminOverviewPage() {
  const { addToast } = useToast();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetchAdminDashboard();
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to load admin dashboard'));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useSocketEvent('donation:updated', () => {
    void loadDashboard(true);
  });
  useSocketEvent('request:updated', () => {
    void loadDashboard(true);
  });
  useSocketEvent('distribution:updated', () => {
    void loadDashboard(true);
  });
  useSocketEvent('activity:new', (payload) => {
    const incoming = payload as ActivityLogItem;
    setData((prev) =>
      prev
        ? {
            ...prev,
            recentActivities: [
              incoming,
              ...prev.recentActivities.filter((a) => a._id !== incoming._id),
            ].slice(0, 12),
          }
        : prev
    );
  });

  const handleQuickNgoVerify = async (ngoId: string, status: 'verified' | 'rejected') => {
    setBusyId(ngoId);
    try {
      await verifyAdminNgo(ngoId, { status });
      addToast({ variant: 'success', title: `NGO marked as ${status}` });
      await loadDashboard();
    } catch (err) {
      addToast({ variant: 'error', title: 'Verification failed', description: getApiErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickDonationReview = async (
    donationId: string,
    decision: 'approve' | 'reject'
  ) => {
    setBusyId(donationId);
    try {
      await reviewAdminDonation(donationId, { decision });
      addToast({
        variant: 'success',
        title: decision === 'approve' ? 'Donation approved' : 'Donation rejected',
      });
      await loadDashboard();
    } catch (err) {
      addToast({ variant: 'error', title: 'Review failed', description: getApiErrorMessage(err) });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardLayout
      title="Admin Control Tower"
      subtitle="Real-time MongoDB analytics, approvals, and distribution oversight"
      actions={
        <div className="flex items-center gap-2">
          <Link to="/admin/analytics">
            <Button variant="outline" size="sm">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              Analytics & Reports
            </Button>
          </Link>
          <Link to="/admin/ai">
            <Button variant="outline" size="sm">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              AI Insights
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => void loadDashboard()} disabled={loading}>
            Refresh
          </Button>
        </div>
      }
    >
      {error ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          title="Total Donations"
          value={data?.stats.totalDonations ?? 0}
          subtitle="All listed resources"
          icon={Package}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Total Donors"
          value={data?.stats.totalDonors ?? 0}
          subtitle="Registered donor accounts"
          icon={Users}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Verified NGOs"
          value={data?.stats.verifiedNgos ?? 0}
          subtitle={`${data?.stats.pendingNgos ?? 0} pending review`}
          icon={Building2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Available Stock"
          value={data?.stats.availableResources ?? 0}
          subtitle="Open for NGO requests"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Pending Requests"
          value={data?.stats.pendingRequests ?? 0}
          subtitle={`${data?.stats.pendingDonations ?? 0} donations pending`}
          icon={Clock}
          tone="amber"
          loading={loading}
        />
        <StatCard
          title="Distributions"
          value={data?.stats.completedDistributions ?? 0}
          subtitle="Completed deliveries"
          icon={Truck}
          tone="navy"
          loading={loading}
        />
      </div>

      {/* Charts */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Donation & Distribution Trends</CardTitle>
            <CardDescription>6-month activity aggregated directly from MongoDB</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.donationTrends ?? []}>
                  <defs>
                    <linearGradient id="donGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#059669" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="distGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0B192C" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#0B192C" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="donations"
                    name="Donations"
                    stroke="#059669"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#donGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="distributions"
                    name="Distributions"
                    stroke="#0B192C"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#distGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resource Category Distribution</CardTitle>
            <CardDescription>Donation volume across the 6 supported categories</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.categoryDistribution ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Bar
                    dataKey="donations"
                    name="Donations"
                    fill="#0B192C"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="remainingQuantity"
                    name="Remaining Units"
                    fill="#059669"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Pending Approvals + Recent Activity */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Pending Approvals Queue</CardTitle>
              <CardDescription>NGO verifications & incoming donation reviews</CardDescription>
            </div>
            <Link to="/admin/users-ngos">
              <Button variant="ghost" size="sm">
                View All
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <Skeleton className="h-40 w-full rounded-xl" />
            ) : (data?.pendingApprovals.ngos.length ?? 0) === 0 &&
              (data?.pendingApprovals.donations.length ?? 0) === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No pending approvals"
                description="All NGO registrations and incoming donations have been reviewed."
              />
            ) : (
              <>
                {data?.pendingApprovals.ngos.map((ngo) => (
                  <div
                    key={ngo._id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-navy-900">
                          {ngo.organizationName}
                        </span>
                        <StatusBadge status={ngo.verificationStatus} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        NGO Reg #: {ngo.registrationNumber}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="emerald"
                        disabled={busyId === ngo._id}
                        onClick={() => handleQuickNgoVerify(ngo._id, 'verified')}
                      >
                        Verify
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === ngo._id}
                        onClick={() => handleQuickNgoVerify(ngo._id, 'rejected')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                ))}

                {data?.pendingApprovals.donations.map((donation) => (
                  <div
                    key={donation._id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-navy-900">
                          {donation.title}
                        </span>
                        <StatusBadge status={donation.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {donation.category} • {donation.totalQuantity} {donation.unit}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="emerald"
                        disabled={busyId === donation._id}
                        onClick={() => handleQuickDonationReview(donation._id, 'approve')}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === donation._id}
                        onClick={() => handleQuickDonationReview(donation._id, 'reject')}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-emerald-600" />
                Recent Platform Activity
              </CardTitle>
              <CardDescription>Audited actions persisted in MongoDB</CardDescription>
            </div>
            <Link to="/admin/operations">
              <Button variant="ghost" size="sm">
                Full Logs
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-40 w-full rounded-xl" />
            ) : (data?.recentActivities.length ?? 0) === 0 ? (
              <EmptyState
                icon={Activity}
                title="No activity recorded yet"
                description="Authentication, verification, and allocation events will appear here."
              />
            ) : (
              <div className="space-y-3">
                {data?.recentActivities.map((log) => (
                  <div
                    key={log._id}
                    className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-medium text-navy-900">{log.description}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {log.actor ? `${log.actor.name} (${log.actor.role})` : 'System'} •{' '}
                        {log.action}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-slate-400">
                      {new Date(log.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
