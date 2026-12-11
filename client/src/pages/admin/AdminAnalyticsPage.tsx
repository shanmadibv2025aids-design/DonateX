import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Clock,
  Layers,
  Package,
  Truck,
  Users,
} from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocketEvent } from '@/context/SocketContext';
import { useAnalyticsFilters } from '@/hooks/useAnalyticsFilters';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { fetchAdminAnalytics } from '@/services/analytics.service';
import type { AdminAnalyticsData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

const PIE_COLORS = ['#0B192C', '#059669', '#0EA5E9', '#F59E0B', '#6366F1', '#14B8A6', '#8B5CF6', '#EC4899', '#EF4444'];

export function AdminAnalyticsPage() {
  const filters = useAnalyticsFilters();
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchAdminAnalytics(filters.buildQueryParams());
        setData(res);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load admin analytics'));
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
  useSocketEvent('request:updated', () => void loadAnalytics(true));
  useSocketEvent('distribution:updated', () => void loadAnalytics(true));

  const s = data?.summary;
  const nonZeroStatuses = (data?.statusBreakdown ?? []).filter((item) => item.count > 0);

  return (
    <DashboardLayout
      title="Platform Analytics & Reports"
      subtitle="Date-filtered platform intelligence, allocation efficiency, distribution performance, and CSV exports"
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
          { label: 'Donations CSV', dataset: 'donations' },
          { label: 'Requests CSV', dataset: 'requests' },
          { label: 'Distributions CSV', dataset: 'distributions' },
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

      {/* Core Donation & Participant Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Donations"
          value={s?.totalDonations ?? 0}
          subtitle={`${s?.pendingDonations ?? 0} pending • ${s?.approvedDonations ?? 0} approved`}
          icon={Package}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Distributed Donations"
          value={s?.distributedDonations ?? 0}
          subtitle={`${s?.rejectedDonations ?? 0} rejected in period`}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="NGO Verification"
          value={`${s?.verifiedNgos ?? 0} / ${s?.totalNgos ?? 0}`}
          subtitle={`${s?.pendingNgos ?? 0} pending NGO verification`}
          icon={Building2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Active Donors"
          value={`${s?.activeDonors ?? 0} / ${s?.totalDonors ?? 0}`}
          subtitle="Active / Total registered donors"
          icon={Users}
          tone="navy"
          loading={loading}
        />
      </div>

      {/* Allocation & Distribution Performance KPIs */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Pending Requests"
          value={s?.pendingRequests ?? 0}
          subtitle={`${s?.approvedRequests ?? 0} approved of ${s?.totalRequests ?? 0} total`}
          icon={Clock}
          tone="amber"
          loading={loading}
        />
        <StatCard
          title="Allocation Efficiency"
          value={`${s?.allocationRatePercent ?? 0}%`}
          subtitle={`${s?.allocatedUnits ?? 0} / ${s?.pledgedUnits ?? 0} pledged units`}
          icon={Layers}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Distribution Completion"
          value={`${s?.distributionCompletionRatePercent ?? 0}%`}
          subtitle={`${s?.completedDistributions ?? 0} completed • ${s?.collectedDistributions ?? 0} collected`}
          icon={Truck}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Avg Fulfillment Time"
          value={`${s?.avgDeliveryHours ?? 0}h`}
          subtitle="Allocation to beneficiary delivery"
          icon={Activity}
          tone="navy"
          loading={loading}
        />
      </div>

      {/* Charts Grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Donation, Request & Distribution Trends</CardTitle>
            <CardDescription>
              Time-series volume ({data?.filter.startDate || 'All time'} to {data?.filter.endDate || 'Present'})
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (data?.trends.length ?? 0) === 0 ? (
              <EmptyState icon={Activity} title="No trend activity" description="Adjust filters to inspect other periods." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data?.trends ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="period" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="donations" name="Donations" stroke="#0B192C" fill="#0B192C" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="requests" name="Requests" stroke="#F59E0B" fill="#F59E0B" fillOpacity={0.15} />
                  <Area type="monotone" dataKey="distributions" name="Distributed" stroke="#059669" fill="#059669" fillOpacity={0.22} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Distribution by Resource Category</CardTitle>
            <CardDescription>Pledged, allocated, and remaining units per category</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.categoryBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="allocatedUnits" name="Allocated Units" fill="#059669" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="remainingUnits" name="Available Units" fill="#0B192C" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Donation Lifecycle Status Split</CardTitle>
            <CardDescription>Current status breakdown for matching donations</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : nonZeroStatuses.length === 0 ? (
              <EmptyState icon={Package} title="No matching donations" description="No donations found inside this window." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroStatuses}
                    dataKey="count"
                    nameKey="status"
                    innerRadius={55}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {nonZeroStatuses.map((entry, idx) => (
                      <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Collection & Distribution Performance</CardTitle>
            <CardDescription>Allocation pipeline stage counts and unit volume</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.distributionPerformance ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="stage" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="count" name="Shipments" fill="#0B192C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="units" name="Units" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
