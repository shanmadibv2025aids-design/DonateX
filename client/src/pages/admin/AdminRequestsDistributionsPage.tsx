import { useCallback, useEffect, useState } from 'react';
import { Activity, ClipboardList, Eye, Search, Truck } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DistributionDetailModal } from '@/components/distributions/DistributionDetailModal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/context/ToastContext';
import { useSocketEvent } from '@/context/SocketContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  fetchAdminActivityLogs,
  fetchDistributions,
  fetchRequests,
  reviewAdminRequest,
} from '@/services/dashboard.service';
import type { ActivityLogItem, DistributionItem, DonationRequestItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function AdminRequestsDistributionsPage() {
  const { addToast } = useToast();
  const [tab, setTab] = useState<'requests' | 'distributions' | 'logs'>('requests');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [requests, setRequests] = useState<DonationRequestItem[]>([]);
  const [distributions, setDistributions] = useState<DistributionItem[]>([]);
  const [logs, setLogs] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [reviewTarget, setReviewTarget] = useState<DonationRequestItem | null>(null);
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [selectedDist, setSelectedDist] = useState<DistributionItem | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [reqs, dists, logRes] = await Promise.all([
        fetchRequests(statusFilter === 'all' ? undefined : statusFilter),
        fetchDistributions(),
        fetchAdminActivityLogs(1),
      ]);
      setRequests(reqs);
      setDistributions(dists);
      setLogs(logRes.logs);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [statusFilter, addToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useSocketEvent('request:updated', () => {
    void loadData(true);
  });
  useSocketEvent('distribution:updated', () => {
    void loadData(true);
  });
  useSocketEvent('activity:new', (payload) => {
    const incoming = payload as ActivityLogItem;
    setLogs((prev) =>
      [incoming, ...prev.filter((l) => l._id !== incoming._id)].slice(0, 15)
    );
  });

  const openReviewModal = (reqItem: DonationRequestItem, defaultDecision: 'approve' | 'reject') => {
    setReviewTarget(reqItem);
    setDecision(defaultDecision);
    setNotes('');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSubmitting(true);
    try {
      await reviewAdminRequest(reviewTarget._id, {
        decision,
        notes: notes.trim() || undefined,
      });
      addToast({
        variant: 'success',
        title: decision === 'approve' ? 'Request approved & stock allocated' : 'Request rejected',
      });
      setReviewTarget(null);
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Review failed', description: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  const filteredRequests = requests.filter((req) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    const ngoName = typeof req.ngo === 'object' ? req.ngo.organizationName.toLowerCase() : '';
    const donTitle = typeof req.donation === 'object' ? req.donation.title.toLowerCase() : '';
    return (
      ngoName.includes(q) ||
      donTitle.includes(q) ||
      req.purpose.toLowerCase().includes(q)
    );
  });

  return (
    <DashboardLayout
      title="Requests, Distributions & Audit Logs"
      subtitle="Approve NGO allocations atomically, monitor deliveries, and inspect audit trails"
    >
      <div className="mb-6 flex flex-wrap gap-2">
        <Button
          variant={tab === 'requests' ? 'default' : 'outline'}
          onClick={() => setTab('requests')}
        >
          <ClipboardList className="h-4 w-4" />
          NGO Requests ({requests.length})
        </Button>
        <Button
          variant={tab === 'distributions' ? 'default' : 'outline'}
          onClick={() => setTab('distributions')}
        >
          <Truck className="h-4 w-4" />
          Distributions ({distributions.length})
        </Button>
        <Button
          variant={tab === 'logs' ? 'default' : 'outline'}
          onClick={() => setTab('logs')}
        >
          <Activity className="h-4 w-4" />
          Audit Logs ({logs.length})
        </Button>
      </div>

      {tab === 'requests' ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>NGO Resource Requests</CardTitle>
              <CardDescription>
                Filter by status and review allocations with mandatory rejection justification
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search NGO or item..."
                  className="pl-9 sm:w-52"
                />
              </div>
              <Select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="sm:w-44"
              >
                <option value="all">All Requests</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="completed">Completed (Distributed)</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : filteredRequests.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No matching NGO requests"
                description="No requests match your current status or search filter."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">NGO</th>
                      <th className="pb-3 pr-4">Resource</th>
                      <th className="pb-3 pr-4">Requested Qty</th>
                      <th className="pb-3 pr-4">Purpose</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRequests.map((req) => {
                      const ngo = typeof req.ngo === 'object' ? req.ngo : null;
                      const donation = typeof req.donation === 'object' ? req.donation : null;
                      return (
                        <tr key={req._id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 pr-4 font-medium text-navy-900">
                            {ngo?.organizationName ?? 'NGO'}
                          </td>
                          <td className="py-3.5 pr-4">
                            <p className="font-medium text-navy-900">{donation?.title ?? 'Resource'}</p>
                            <p className="text-xs text-slate-500">
                              Remaining: {donation?.remainingQuantity ?? 0} {donation?.unit ?? ''}
                            </p>
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-navy-900">
                            {req.requestedQuantity} {donation?.unit ?? 'units'}
                          </td>
                          <td className="max-w-xs py-3.5 pr-4 text-xs text-slate-600">
                            <p>{req.purpose}</p>
                            {req.adminNotes ? (
                              <p className="mt-1 text-slate-400">Note: {req.adminNotes}</p>
                            ) : null}
                          </td>
                          <td className="py-3.5 pr-4">
                            <div className="flex flex-col items-start gap-1">
                              <StatusBadge status={req.status} />
                              {req.distributionStatus ? (
                                <span className="text-[11px] font-medium text-emerald-700">
                                  Delivery: {req.distributionStatus}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-3.5 text-right">
                            {req.status === 'pending' ? (
                              <div className="inline-flex gap-2">
                                <Button
                                  size="sm"
                                  variant="emerald"
                                  onClick={() => openReviewModal(req, 'approve')}
                                >
                                  Approve & Allocate
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openReviewModal(req, 'reject')}
                                >
                                  Reject
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-slate-400">Reviewed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : tab === 'distributions' ? (
        <Card>
          <CardHeader>
            <CardTitle>Distribution Monitoring</CardTitle>
            <CardDescription>End-to-end collection scheduling and beneficiary delivery tracking</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : distributions.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No distributions yet"
                description="Approved NGO allocations appear here as they move through collection and distribution."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">Resource</th>
                      <th className="pb-3 pr-4">NGO Partner</th>
                      <th className="pb-3 pr-4">Allocated Qty</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 pr-4">Updated</th>
                      <th className="pb-3 text-right">Milestones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {distributions.map((dist) => {
                      const donation = typeof dist.donation === 'object' ? dist.donation : null;
                      const ngo = typeof dist.ngo === 'object' ? dist.ngo : null;
                      return (
                        <tr key={dist._id}>
                          <td className="py-3.5 pr-4 font-medium text-navy-900">
                            {donation?.title ?? 'Resource'}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-700">
                            {ngo?.organizationName ?? 'NGO'}
                          </td>
                          <td className="py-3.5 pr-4 font-semibold text-navy-900">
                            {dist.allocatedQuantity} {donation?.unit ?? 'units'}
                          </td>
                          <td className="py-3.5 pr-4">
                            <StatusBadge status={dist.status} />
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-500">
                            {new Date(dist.updatedAt).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setSelectedDist(dist)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Milestones
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Security & Administrative Audit Logs</CardTitle>
            <CardDescription>Immutable log of authentication, allocation, and distribution events</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : logs.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No audit events yet"
                description="System audit logs will populate as actions occur."
              />
            ) : (
              <div className="space-y-3">
                {logs.map((log) => (
                  <div
                    key={log._id}
                    className="flex flex-col justify-between gap-1 rounded-xl border border-slate-200 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div>
                      <p className="text-sm font-medium text-navy-900">{log.description}</p>
                      <p className="text-xs text-slate-500">
                        Action: {log.action} • Actor:{' '}
                        {log.actor ? `${log.actor.name} (${log.actor.email})` : 'System'}
                      </p>
                    </div>
                    <span className="text-xs text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={
          decision === 'approve'
            ? 'Approve & Allocate Resource Request'
            : 'Reject Resource Request'
        }
        description={
          reviewTarget && typeof reviewTarget.donation === 'object'
            ? `Requested: ${reviewTarget.requestedQuantity} ${reviewTarget.donation.unit} of ${reviewTarget.donation.title}`
            : undefined
        }
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="req-decision">Decision</Label>
            <Select
              id="req-decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value as 'approve' | 'reject')}
            >
              <option value="approve">Approve & Deduct Stock</option>
              <option value="reject">Reject Request</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-notes">
              {decision === 'reject'
                ? 'Rejection Reason (Required, min 5 characters)'
                : 'Allocation Note (Optional)'}
            </Label>
            <Textarea
              id="req-notes"
              placeholder={
                decision === 'reject'
                  ? 'Explain why this request cannot be approved...'
                  : 'Optional instructions for pickup or allocation...'
              }
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              required={decision === 'reject'}
              minLength={decision === 'reject' ? 5 : undefined}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant={decision === 'approve' ? 'emerald' : 'destructive'}
              disabled={submitting}
            >
              {submitting
                ? 'Processing...'
                : decision === 'approve'
                  ? 'Confirm Allocation'
                  : 'Confirm Rejection'}
            </Button>
          </div>
        </form>
      </Modal>

      <DistributionDetailModal
        distribution={selectedDist}
        onClose={() => setSelectedDist(null)}
      />
    </DashboardLayout>
  );
}
