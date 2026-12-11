import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSocketEvent } from '@/context/SocketContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { fetchNgoDashboard } from '@/services/dashboard.service';
import type { NgoDashboardData } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function NgoOverviewPage() {
  const [data, setData] = useState<NgoDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await fetchNgoDashboard();
      setData(res);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load NGO dashboard'));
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
  useSocketEvent('ngo:verification_updated', () => {
    void loadDashboard(true);
  });

  const verificationStatus = data?.ngo?.verificationStatus;

  return (
    <DashboardLayout
      title="NGO Receiver Dashboard"
      subtitle={data?.ngo ? `${data.ngo.organizationName} • Reg #${data.ngo.registrationNumber}` : ''}
      actions={
        <div className="flex items-center gap-2">
          <Link to="/ngo/analytics">
            <Button variant="outline" size="sm">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              Analytics
            </Button>
          </Link>
          <Link to="/ngo/resources">
            <Button variant="emerald" size="sm">
              <Search className="h-4 w-4" />
              Browse Resources
            </Button>
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {verificationStatus && verificationStatus !== 'verified' ? (
        <div className="mb-6 flex flex-col justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-sm font-semibold text-amber-900">
                NGO Verification Status: {verificationStatus.toUpperCase()}
              </p>
              <p className="mt-0.5 text-xs text-amber-800">
                {verificationStatus === 'pending'
                  ? 'Your registration is awaiting administrator verification. You can browse available resources, and once verified you can submit allocation requests.'
                  : `Verification was rejected.${data?.ngo?.verificationNotes ? ` Note: ${data.ngo.verificationNotes}` : ''}`}
              </p>
            </div>
          </div>
          <Link to="/ngo/profile">
            <Button size="sm" variant="outline">
              Review NGO Profile
            </Button>
          </Link>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          title="Available Resources"
          value={data?.stats.availableResources ?? 0}
          subtitle="Open listings ready to request"
          icon={Package}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Submitted Requests"
          value={data?.stats.submittedRequests ?? 0}
          subtitle="Total requests filed"
          icon={ClipboardList}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Approved Requests"
          value={data?.stats.approvedRequests ?? 0}
          subtitle="Allocated to your NGO"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
        <StatCard
          title="Collected"
          value={data?.stats.collectedResources ?? 0}
          subtitle="Picked up from donors"
          icon={Truck}
          tone="navy"
          loading={loading}
        />
        <StatCard
          title="Distributed"
          value={data?.stats.distributedCount ?? 0}
          subtitle="Completed field deliveries"
          icon={CheckCircle2}
          tone="emerald"
          loading={loading}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Requests</CardTitle>
              <CardDescription>Approval progress on your submitted resource requests</CardDescription>
            </div>
            <Link to="/ngo/distributions">
              <Button variant="ghost" size="sm">
                View All
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full rounded-xl" />
            ) : (data?.recentRequests.length ?? 0) === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No requests submitted yet"
                description="Browse available donations to request essential stock for your community programs."
                action={
                  <Link to="/ngo/resources">
                    <Button variant="emerald" size="sm">
                      Browse Available Stock
                    </Button>
                  </Link>
                }
              />
            ) : (
              <div className="space-y-3">
                {data?.recentRequests.map((req) => {
                  const donation = typeof req.donation === 'object' ? req.donation : null;
                  return (
                    <div
                      key={req._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-900">
                          {donation?.title ?? 'Resource'}
                        </p>
                        <p className="text-xs text-slate-500">
                          Requested: {req.requestedQuantity} {donation?.unit ?? 'units'}
                        </p>
                      </div>
                      <StatusBadge status={req.status} />
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Active & Completed Distributions</CardTitle>
              <CardDescription>Track pickup readiness and distribution milestones</CardDescription>
            </div>
            <Link to="/ngo/distributions">
              <Button variant="ghost" size="sm">
                Manage
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full rounded-xl" />
            ) : (data?.recentDistributions.length ?? 0) === 0 ? (
              <EmptyState
                icon={Truck}
                title="No allocated resources yet"
                description="Approved requests appear here for collection scheduling and distribution reporting."
              />
            ) : (
              <div className="space-y-3">
                {data?.recentDistributions.map((dist) => {
                  const donation = typeof dist.donation === 'object' ? dist.donation : null;
                  return (
                    <div
                      key={dist._id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-900">
                          {donation?.title ?? 'Allocated Resource'}
                        </p>
                        <p className="text-xs text-slate-500">
                          Quantity: {dist.allocatedQuantity} {donation?.unit ?? 'units'}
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
