import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardList, Clock, Package, ShieldCheck, Truck } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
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
import { fetchNgoAnalytics } from '@/services/analytics.service';
import type { NgoAnalyticsData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function NgoAnalyticsPage() {
  const filters = useAnalyticsFilters();
  const [data, setData] = useState<NgoAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchNgoAnalytics(filters.buildQueryParams());
        setData(res);
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load NGO analytics'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filters.buildQueryParams]
  );

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  useSocketEvent('request:updated', () => void loadAnalytics(true));
  useSocketEvent('distribution:updated', () => void loadAnalytics(true));

  const s = data?.summary;

  return (
    <DashboardLayout
      title="NGO Operations & Analytics"
      subtitle="Monitor request approvals, allocated unit volume, collection timelines, and community distributions"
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
          { label: 'My Requests CSV', dataset: 'requests' },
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
          title="Submitted Requests"
          value={s?.submittedRequests ?? 0}
          subtitle={`${s?.pendingRequests ?? 0} pending • ${s?.rejectedRequests ?? 0} rejected`}
          icon={ClipboardList}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Approval Rate"
          value={`${s?.approvalRatePercent ?? 0}%`}
          subtitle={`${s?.approvedRequests ?? 0} approved requests`}
          icon={ShieldCheck}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Allocated Volume"
          value={s?.totalAllocatedUnits ?? 0}
          subtitle={`of ${s?.totalRequestedUnits ?? 0} requested units`}
          icon={Package}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Completed Deliveries"
          value={s?.distributedCount ?? 0}
          subtitle={`${s?.collectedCount ?? 0} collected • ${s?.distributionCompletionRatePercent ?? 0}% complete`}
          icon={Truck}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Avg Fulfillment"
          value={`${s?.avgFulfillmentHours ?? 0}h`}
          subtitle="Allocation to beneficiary dropoff"
          icon={Clock}
          tone="amber"
          loading={loading}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Request & Distribution Trend</CardTitle>
            <CardDescription>Requests filed vs completed beneficiary distributions</CardDescription>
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
                  <Area type="monotone" dataKey="requests" name="Requests" stroke="#0B192C" fill="#0B192C" fillOpacity={0.18} />
                  <Area type="monotone" dataKey="distributions" name="Distributed" stroke="#059669" fill="#059669" fillOpacity={0.22} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resources Requested by Category</CardTitle>
            <CardDescription>Requested vs approved quantity breakdown</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (data?.categoryBreakdown.length ?? 0) === 0 ? (
              <EmptyState icon={Package} title="No category requests" description="No requests match your filters." />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.categoryBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortName" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="requestedUnits" name="Requested Units" fill="#0B192C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="approvedUnits" name="Approved Units" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Distribution Pipeline Breakdown</CardTitle>
            <CardDescription>Current stage counts across your allocated resources</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full rounded-xl" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.distributionBreakdown ?? []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="stage" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} allowDecimals={false} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="count" name="Records" fill="#0B192C" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="units" name="Units" fill="#059669" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Distribution Outcomes</CardTitle>
            <CardDescription>Completed & active distributions inside this date window</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-3">
                <Skeleton className="h-12 w-full rounded-xl" />
                <Skeleton className="h-12 w-full rounded-xl" />
              </div>
            ) : (data?.recentDistributions.length ?? 0) === 0 ? (
              <EmptyState icon={CheckCircle2} title="No distributions yet" description="Approved allocations appear here." />
            ) : (
              <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                {data?.recentDistributions.map((dist) => {
                  const don = typeof dist.donation === 'object' ? dist.donation : null;
                  return (
                    <div
                      key={dist._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B192C]">
                          {don?.title || 'Resource Allocation'}
                        </p>
                        <p className="text-xs text-slate-500">
                          {dist.allocatedQuantity} {don?.unit || 'units'} • Updated{' '}
                          {new Date(dist.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <StatusBadge status={dist.status} />
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
