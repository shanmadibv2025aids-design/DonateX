import { useCallback, useEffect, useState } from 'react';
import { Calendar, Clock, MapPin, Package } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { resolveFileUrl } from '@/services/api';
import { fetchDonationById, transitionDonationStatus } from '@/services/dashboard.service';
import type { DonationDetailResponse, DonationStatus } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

interface DonationDetailModalProps {
  donationId: string | null;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
}

export function DonationDetailModal({
  donationId,
  onClose,
  onUpdated,
}: DonationDetailModalProps) {
  const { user } = useAuth();
  const { addToast } = useToast();

  const [detail, setDetail] = useState<DonationDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<DonationStatus | ''>('');
  const [note, setNote] = useState('');
  const [updating, setUpdating] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!donationId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDonationById(donationId);
      setDetail(res);
      setNextStatus(res.allowedNextStatuses[0] ?? '');
      setNote('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load donation details'));
    } finally {
      setLoading(false);
    }
  }, [donationId]);

  useEffect(() => {
    if (donationId) {
      void loadDetail();
    } else {
      setDetail(null);
    }
  }, [donationId, loadDetail]);

  const handleTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donationId || !nextStatus) return;
    setUpdating(true);
    try {
      await transitionDonationStatus(donationId, {
        status: nextStatus,
        note: note || undefined,
      });
      addToast({ variant: 'success', title: `Donation moved to ${nextStatus}` });
      await loadDetail();
      if (onUpdated) await onUpdated();
    } catch (err) {
      addToast({ variant: 'error', title: 'Transition failed', description: getApiErrorMessage(err) });
    } finally {
      setUpdating(false);
    }
  };

  const donation = detail?.donation;
  const allocatedQty = donation ? donation.totalQuantity - donation.remainingQuantity : 0;

  return (
    <Modal
      open={Boolean(donationId)}
      onClose={onClose}
      title={donation?.title ?? 'Donation Details'}
      description={donation ? `${donation.category} • Condition: ${donation.condition}` : undefined}
      maxWidthClass="max-w-2xl"
    >
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-20 w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      ) : donation ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge status={donation.status} />
              <Badge variant="slate">{donation.category}</Badge>
            </div>
            <span className="text-xs text-slate-500">
              Listed {new Date(donation.createdAt).toLocaleString()}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-slate-700">{donation.description}</p>

          {donation.images && donation.images.length > 0 ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {donation.images.map((img, idx) => (
                <a
                  key={`${img.url}-${idx}`}
                  href={resolveFileUrl(img.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 transition-opacity hover:opacity-90"
                >
                  <img
                    src={resolveFileUrl(img.url)}
                    alt={`${donation.title} photo ${idx + 1}`}
                    className="h-24 w-full object-cover"
                  />
                </a>
              ))}
            </div>
          ) : null}

          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Available Stock</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-bold text-navy-900">
                <Package className="h-4 w-4 text-emerald-600" />
                {donation.remainingQuantity} / {donation.totalQuantity} {donation.unit}
              </p>
              <p className="text-[11px] text-slate-500">{allocatedQty} allocated</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Pickup Location</p>
              <p className="mt-1 flex items-start gap-1.5 text-xs font-medium text-navy-900">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span>{donation.pickupLocation}</span>
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Expiry Date</p>
              <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-navy-900">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {donation.expiryDate
                  ? new Date(donation.expiryDate).toLocaleDateString()
                  : 'Not applicable'}
              </p>
            </div>
          </div>

          {/* Admin Lifecycle Transition Control */}
          {user?.role === 'admin' && (detail?.allowedNextStatuses.length ?? 0) > 0 ? (
            <form
              onSubmit={handleTransition}
              className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4"
            >
              <p className="text-sm font-semibold text-navy-900">
                Advance Donation Lifecycle (Admin)
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="lifecycle-next">Valid Next Status</Label>
                  <Select
                    id="lifecycle-next"
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as DonationStatus)}
                  >
                    {detail?.allowedNextStatuses.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="lifecycle-note">Audit Note (Optional)</Label>
                  <Textarea
                    id="lifecycle-note"
                    className="min-h-[40px]"
                    placeholder="Reason or verification comment..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <Button type="submit" size="sm" variant="emerald" disabled={updating}>
                  {updating ? 'Updating...' : 'Apply Status Transition'}
                </Button>
              </div>
            </form>
          ) : null}

          {/* Lifecycle Status History */}
          <div>
            <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy-900">
              <Clock className="h-4 w-4 text-emerald-600" />
              Lifecycle Status Timeline
            </h4>
            {!donation.statusHistory || donation.statusHistory.length === 0 ? (
              <p className="text-xs text-slate-500">Current status: {donation.status}</p>
            ) : (
              <div className="space-y-2.5 border-l-2 border-emerald-200 pl-4">
                {donation.statusHistory.map((entry, idx) => {
                  const actor =
                    entry.changedBy && typeof entry.changedBy === 'object'
                      ? `${entry.changedBy.name} (${entry.changedBy.role})`
                      : entry.role || 'System';
                  return (
                    <div key={`${entry.status}-${idx}`} className="text-xs">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={entry.status} />
                        <span className="text-slate-400">
                          {new Date(entry.changedAt).toLocaleString()}
                        </span>
                      </div>
                      {entry.note ? <p className="mt-1 text-slate-700">{entry.note}</p> : null}
                      <p className="mt-0.5 text-[11px] text-slate-400">By {actor}</p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
