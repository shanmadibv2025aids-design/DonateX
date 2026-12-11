import { useCallback, useEffect, useState } from 'react';
import { Award, Building2, CheckCircle2, HeartHandshake, Package, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AnalyticsFilterBar } from '@/components/analytics/AnalyticsFilterBar';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocketEvent } from '@/context/SocketContext';
import { useAnalyticsFilters } from '@/hooks/useAnalyticsFilters';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { fetchDonorAnalytics } from '@/services/analytics.service';
import type { DonorAnalyticsData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

const DONOR_COLORS = ['#0B192C', '#059669', '#0EA5E9', '#F59E0B', '#6366F1', '#EF4444'];

export function DonorAnalyticsPage() {
  const filters = useAnalyticsFilters();
  const [data, setData] = useState<DonorAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchDonorAnalytics(filters.buildQueryParams());
        setData(res);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load donor analytics'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filters.buildQueryParams]
  );

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useSocketEvent('donation:updated', () => void loadAnalytics(true));
  useSocketEvent('distribution:updated', () => void loadAnalytics(true));

  const s = data?.summary;

  return (
    <DashboardLayout
      title="Donor Impact & Analytics"
      subtitle="Track your historical contributions, approval outcomes, category split, and beneficiary reach"
      actions={
        <Button variant="outline" size="sm" onClick={() => void loadAnalytics()} disabled={loading}>
          Refresh Data
        </Button>
      }
    >
      <AnalyticsFilterBar
        range={filters.range}
        startDate={filters.startDate}
        endDate={filters.endDate}
        category={filters.category}
        exportOptions={[
          { label: 'My Donations CSV', dataset: 'donations' },
          { label: 'My Distributions CSV', dataset: 'distributions' },
        ]}
        exporting={filters.exporting}
        onRangeChange={filters.handleRangeChange}
        onStartDateChange={filters.handleStartDateChange}
        onEndDateChange={filters.handleEndDateChange}
        onCategoryChange={filters.setCategory}
        onReset={filters.handleReset}
        onExport={filters.handleExport}
      />

      {error ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Total Contributions"
          value={s?.totalDonations ?? 0}
          subtitle={`${s?.pledgedUnits ?? 0} units pledged`}
          icon={HeartHandshake}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Approved Listings"
          value={s?.approvedDonations ?? 0}
          subtitle={`${s?.pendingDonations ?? 0} awaiting review`}
          icon={Package}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Distributed Donations"
          value={s?.distributedDonations ?? 0}
          subtitle={`${s?.allocatedUnits ?? 0} total units matched`}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Fulfillment Rate"
          value={`${s?.fulfillmentRatePercent ?? 0}%`}
          subtitle={`${s?.remainingUnits ?? 0} units remaining`}
          icon={TrendingUp}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="NGOs Supported"
          value={s?.partnerNgosSupported ?? 0}
          subtitle="Distinct partner organizations"
          icon={Building2}
          tone="amber"
          loading={loading}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Contribution & Distribution Velocity</CardTitle>
            <CardDescription>Donations submitted vs completed deliveries over time</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.trends ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="period" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="donations" name="Donations Listed" stroke="#0B192C" fill="#0B192C" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="distributions" name="Distributed" stroke="#059669" fill="#059669" fillOpacity={0.22} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Approval & Status Breakdown</CardTitle>
            <CardDescription>Current stage of your listed items</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (data?.statusBreakdown.length ?? 0) === 0 ? (
              <EmptyState icon={Award} title="No data in window" description="Adjust filters or create a donation." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.statusBreakdown ?? []}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {(data?.statusBreakdown ?? []).map((entry, idx) => (
                      <Cell key={entry.status} fill={DONOR_COLORS[idx % DONOR_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Category Impact Breakdown</CardTitle>
            <CardDescription>Allocated vs remaining units across categories</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (data?.categoryBreakdown.length ?? 0) === 0 ? (
              <EmptyState icon={Package} title="No category data" description="No contributions match these filters." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.categoryBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="allocatedUnits" name="Allocated Units" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="remainingUnits" name="Remaining Units" fill="#0B192C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contribution History</CardTitle>
            <CardDescription>Individual donations matching your selected filters</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : (data?.history.length ?? 0) === 0 ? (
              <EmptyState icon={HeartHandshake} title="No donations in window" description="Try expanding the date range." />
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {data?.history.map((item) => (
                  <div
                    key={item._id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0B192C]">{item.title}</p>
                      <p className="text-xs text-slate-500">
                        {item.category} • {item.remainingQuantity}/{item.totalQuantity} {item.unit} •{' '}
                        {new Date(item.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                    <StatusBadge status={item.status} />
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
