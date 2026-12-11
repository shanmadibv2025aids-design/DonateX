import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Eye, Truck, XCircle } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { FileUploadField } from '@/components/common/FileUploadField';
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
import { useSocketEvent } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  cancelRequest,
  fetchDistributions,
  fetchRequests,
  updateDistributionStatus,
  uploadDistributionEvidence,
} from '@/services/dashboard.service';
import type { DistributionItem, DistributionStatus, DonationRequestItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function NgoRequestsDistributionsPage() {
  const { addToast } = useToast();
  const [requests, setRequests] = useState<DonationRequestItem[]>([]);
  const [distributions, setDistributions] = useState<DistributionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const [detailDist, setDetailDist] = useState<DistributionItem | null>(null);
  const [updateTarget, setUpdateTarget] = useState<DistributionItem | null>(null);
  const [nextStatus, setNextStatus] = useState<Exclude<DistributionStatus, 'Allocated'>>(
    'Ready for Collection'
  );
  const [scheduledCollectionAt, setScheduledCollectionAt] = useState('');
  const [collectedByName, setCollectedByName] = useState('');
  const [beneficiarySummary, setBeneficiarySummary] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [evidenceProgress, setEvidenceProgress] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [reqList, distList] = await Promise.all([fetchRequests(), fetchDistributions()]);
      setRequests(reqList);
      setDistributions(distList);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useSocketEvent('request:updated', () => {
    void loadData(true);
  });
  useSocketEvent('distribution:updated', () => {
    void loadData(true);
  });

  const handleCancelRequest = async (reqId: string) => {
    setCancellingId(reqId);
    try {
      await cancelRequest(reqId);
      addToast({ variant: 'success', title: 'Pending request cancelled' });
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Cancel failed', description: getApiErrorMessage(err) });
    } finally {
      setCancellingId(null);
    }
  };

  const openUpdateModal = (dist: DistributionItem) => {
    setUpdateTarget(dist);
    setNextStatus(
      dist.status === 'Allocated'
        ? 'Ready for Collection'
        : dist.status === 'Ready for Collection'
          ? 'Collected'
          : 'Distributed'
    );
    setScheduledCollectionAt(
      dist.scheduledCollectionAt
        ? new Date(dist.scheduledCollectionAt).toISOString().slice(0, 16)
        : ''
    );
    setCollectedByName(dist.collectedByName || '');
    setBeneficiarySummary(dist.beneficiarySummary || '');
    setEvidenceNote(dist.evidenceNote || '');
    setEvidenceUrl(dist.evidenceUrl || '');
    setEvidenceFiles([]);
    setEvidenceProgress(null);
  };

  const handleUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateTarget) return;
    setSubmitting(true);
    try {
      let resolvedEvidenceUrl = evidenceUrl || undefined;
      if (evidenceFiles.length > 0) {
        setEvidenceProgress(5);
        const uploaded = await uploadDistributionEvidence(
          updateTarget._id,
          evidenceFiles[0],
          setEvidenceProgress
        );
        resolvedEvidenceUrl = uploaded.evidenceUrl;
      }

      await updateDistributionStatus(updateTarget._id, {
        status: nextStatus,
        scheduledCollectionAt: scheduledCollectionAt || undefined,
        collectedByName: collectedByName || undefined,
        beneficiarySummary: beneficiarySummary || undefined,
        evidenceNote: evidenceNote || undefined,
        evidenceUrl: resolvedEvidenceUrl,
      });
      addToast({ variant: 'success', title: `Distribution updated to ${nextStatus}` });
      setUpdateTarget(null);
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Update failed', description: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
      setEvidenceProgress(null);
    }
  };

  return (
    <DashboardLayout
      title="Requests & Distribution History"
      subtitle="Cancel pending requests, schedule pickups, and update distribution milestones"
    >
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-emerald-600" />
              Allocated Resources & Distribution History
            </CardTitle>
            <CardDescription>
              Schedule collection, log pickup personnel, and record field delivery impact
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : distributions.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No allocations yet"
                description="Once an administrator approves your resource request, it appears here."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">Resource</th>
                      <th className="pb-3 pr-4">Quantity</th>
                      <th className="pb-3 pr-4">Pickup Location</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {distributions.map((dist) => {
                      const donation = typeof dist.donation === 'object' ? dist.donation : null;
                      return (
                        <tr key={dist._id}>
                          <td className="py-3.5 pr-4">
                            <p className="font-semibold text-navy-900">
                              {donation?.title ?? 'Resource'}
                            </p>
                            {dist.beneficiarySummary ? (
                              <p className="text-xs text-slate-500">{dist.beneficiarySummary}</p>
                            ) : null}
                          </td>
                          <td className="py-3.5 pr-4 font-medium text-navy-900">
                            {dist.allocatedQuantity} {donation?.unit ?? 'units'}
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-600">
                            {donation?.pickupLocation ?? '-'}
                          </td>
                          <td className="py-3.5 pr-4">
                            <StatusBadge status={dist.status} />
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDetailDist(dist)}
                                aria-label="View milestone history"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                History
                              </Button>
                              {dist.status !== 'Distributed' ? (
                                <Button
                                  size="sm"
                                  variant="emerald"
                                  onClick={() => openUpdateModal(dist)}
                                >
                                  Update Milestone
                                </Button>
                              ) : null}
                            </div>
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

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-navy-900" />
              Submitted Requests
            </CardTitle>
            <CardDescription>Complete log of your organization&apos;s resource requests</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-44 w-full rounded-xl" />
            ) : requests.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No submitted requests"
                description="Requests submitted from Browse Resources will be listed here."
              />
            ) : (
              <div className="space-y-3">
                {requests.map((req) => {
                  const donation = typeof req.donation === 'object' ? req.donation : null;
                  return (
                    <div
                      key={req._id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-900">
                          {donation?.title ?? 'Resource'} • {req.requestedQuantity}{' '}
                          {donation?.unit ?? 'units'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{req.purpose}</p>
                        {req.adminNotes ? (
                          <p className="mt-1 text-xs text-slate-500">Admin note: {req.adminNotes}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={req.status} />
                        {req.status === 'pending' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={cancellingId === req._id}
                            onClick={() => handleCancelRequest(req._id)}
                          >
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <DistributionDetailModal
        distribution={detailDist}
        onClose={() => setDetailDist(null)}
      />

      <Modal
        open={Boolean(updateTarget)}
        onClose={() => setUpdateTarget(null)}
        title="Update Distribution Milestone"
        description="Schedule pickup, record collector details, and log delivery evidence."
      >
        <form onSubmit={handleUpdateSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dist-status">Next Milestone</Label>
            <Select
              id="dist-status"
              value={nextStatus}
              onChange={(e) =>
                setNextStatus(e.target.value as Exclude<DistributionStatus, 'Allocated'>)
              }
            >
              {updateTarget?.status === 'Allocated' ? (
                <option value="Ready for Collection">Ready for Collection</option>
              ) : null}
              {updateTarget?.status === 'Allocated' ||
              updateTarget?.status === 'Ready for Collection' ? (
                <option value="Collected">Collected</option>
              ) : null}
              <option value="Distributed">Distributed</option>
            </Select>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dist-schedule">Scheduled Collection (Optional)</Label>
              <Input
                id="dist-schedule"
                type="datetime-local"
                value={scheduledCollectionAt}
                onChange={(e) => setScheduledCollectionAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dist-collector">Collected By (Optional)</Label>
              <Input
                id="dist-collector"
                placeholder="Volunteer / driver name"
                value={collectedByName}
                onChange={(e) => setCollectedByName(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dist-summary">Beneficiary Distribution Summary (Optional)</Label>
            <Textarea
              id="dist-summary"
              placeholder="e.g., Distributed to 45 families at East Shelter..."
              value={beneficiarySummary}
              onChange={(e) => setBeneficiarySummary(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dist-ev-note">Evidence Note (Optional)</Label>
              <Input
                id="dist-ev-note"
                placeholder="Receipt # or handover note"
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dist-ev-url">Evidence URL (Optional)</Label>
              <Input
                id="dist-ev-url"
                placeholder="https://..."
                value={evidenceUrl}
                onChange={(e) => setEvidenceUrl(e.target.value)}
              />
            </div>
          </div>

          <FileUploadField
            accept="document"
            multiple={false}
            selectedFiles={evidenceFiles}
            onFilesChange={setEvidenceFiles}
            uploadProgress={evidenceProgress}
            label="Upload Evidence Receipt / Photo (Optional)"
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setUpdateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Updating...' : 'Save Milestone'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
