import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, CheckCircle2, Clock, HeartHandshake, Package, Plus } from 'lucide-react';
import {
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
import { DonationFormModal } from '@/components/donations/DonationFormModal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocketEvent } from '@/context/SocketContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { fetchDonorDashboard } from '@/services/dashboard.service';
import type { DonorDashboardData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function DonorOverviewPage() {
  const [data, setData] = useState<DonorDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetchDonorDashboard();
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load donor dashboard'));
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

  return (
    <DashboardLayout
      title="Donor Dashboard"
      subtitle="Track your resource listings, active allocations, and completed distributions"
      actions={
        <div className="flex items-center gap-2">
          <Link to="/donor/analytics">
            <Button variant="outline" size="sm">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              Analytics
            </Button>
          </Link>
          <Button variant="emerald" size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New Donation
          </Button>
        </div>
      }
    >
      {error ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Donations"
          value={data?.stats.totalDonations ?? 0}
          subtitle={`${data?.stats.totalUnitsDonated ?? 0} total units pledged`}
          icon={HeartHandshake}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Active Donations"
          value={data?.stats.activeDonations ?? 0}
          subtitle={`${data?.stats.remainingUnits ?? 0} units remaining`}
          icon={Package}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Pending Review"
          value={data?.stats.pendingDonations ?? 0}
          subtitle="Awaiting admin approval"
          icon={Clock}
          tone="amber"
          loading={loading}
        />
        <StatCard
          title="Completed"
          value={data?.stats.completedDonations ?? 0}
          subtitle="Distributed to communities"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Your Contributions by Category</CardTitle>
            <CardDescription>Aggregated directly from your MongoDB donation history</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (data?.categoryBreakdown.length ?? 0) === 0 ? (
              <EmptyState
                icon={Package}
                title="No donation data yet"
                description="Create your first resource donation to view category analytics."
                action={
                  <Button variant="emerald" size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Donate Resource
                  </Button>
                }
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.categoryBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="units" name="Units Donated" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Donations</CardTitle>
              <CardDescription>Latest status updates on your listings</CardDescription>
            </div>
            <Link to="/donor/donations">
              <Button variant="ghost" size="sm">
                Manage All
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : (data?.recentDonations.length ?? 0) === 0 ? (
              <EmptyState
                icon={HeartHandshake}
                title="No donations listed yet"
                description="Click New Donation above to list food, clothes, medical supplies, books, or electronics."
              />
            ) : (
              <div className="space-y-3">
                {data?.recentDonations.map((d) => (
                  <div
                    key={d._id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-navy-900">{d.title}</p>
                      <p className="text-xs text-slate-500">
                        {d.category} • {d.remainingQuantity}/{d.totalQuantity} {d.unit}
                      </p>
                    </div>
                    <StatusBadge status={d.status} />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <DonationFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        editingDonation={null}
        onSuccess={loadDashboard}
      />
    </DashboardLayout>
  );
}
