import { Calendar, Clock, ExternalLink, MapPin, Package, UserCheck } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Modal } from '@/components/ui/modal';
import { resolveFileUrl } from '@/services/api';
import type { DistributionItem } from '@/types';

interface DistributionDetailModalProps {
  distribution: DistributionItem | null;
  onClose: () => void;
}

export function DistributionDetailModal({
  distribution,
  onClose,
}: DistributionDetailModalProps) {
  if (!distribution) return null;

  const donation = typeof distribution.donation === 'object' ? distribution.donation : null;
  const ngo = typeof distribution.ngo === 'object' ? distribution.ngo : null;

  return (
    <Modal
      open={Boolean(distribution)}
      onClose={onClose}
      title={donation?.title ?? 'Distribution Details'}
      description={`${ngo?.organizationName ?? 'NGO Partner'} • ${distribution.allocatedQuantity} ${donation?.unit ?? 'units'}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge status={distribution.status} />
          <span className="text-xs text-slate-500">
            Updated {new Date(distribution.updatedAt).toLocaleString()}
          </span>
        </div>

        <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
          <div className="space-y-1 text-xs">
            <p className="font-medium text-slate-500">Pickup Location</p>
            <p className="flex items-start gap-1.5 font-medium text-navy-900">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>{donation?.pickupLocation ?? 'See donation record'}</span>
            </p>
          </div>
          <div className="space-y-1 text-xs">
            <p className="font-medium text-slate-500">Allocated Stock</p>
            <p className="flex items-center gap-1.5 font-semibold text-navy-900">
              <Package className="h-3.5 w-3.5 text-emerald-600" />
              {distribution.allocatedQuantity} {donation?.unit ?? 'units'}
            </p>
          </div>
          {distribution.scheduledCollectionAt ? (
            <div className="space-y-1 text-xs">
              <p className="font-medium text-slate-500">Scheduled Collection</p>
              <p className="flex items-center gap-1.5 font-medium text-navy-900">
                <Calendar className="h-3.5 w-3.5 text-slate-500" />
                {new Date(distribution.scheduledCollectionAt).toLocaleString()}
              </p>
            </div>
          ) : null}
          {distribution.collectedByName ? (
            <div className="space-y-1 text-xs">
              <p className="font-medium text-slate-500">Collected By</p>
              <p className="flex items-center gap-1.5 font-medium text-navy-900">
                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                {distribution.collectedByName}
              </p>
            </div>
          ) : null}
        </div>

        {(distribution.beneficiarySummary || distribution.evidenceNote || distribution.evidenceUrl) ? (
          <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 text-xs">
            {distribution.beneficiarySummary ? (
              <p className="text-navy-900">
                <span className="font-semibold">Beneficiary Impact: </span>
                {distribution.beneficiarySummary}
              </p>
            ) : null}
            {distribution.evidenceNote ? (
              <p className="text-slate-700">
                <span className="font-semibold">Verification / Evidence Note: </span>
                {distribution.evidenceNote}
              </p>
            ) : null}
            {distribution.evidenceUrl ? (
              <a
                href={resolveFileUrl(distribution.evidenceUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
              >
                View Distribution Evidence
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : null}
          </div>
        ) : null}

        <div>
          <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-navy-900">
            <Clock className="h-4 w-4 text-emerald-600" />
            Chronological Milestone History
          </h4>
          {!distribution.milestoneHistory || distribution.milestoneHistory.length === 0 ? (
            <p className="text-xs text-slate-500">Current milestone: {distribution.status}</p>
          ) : (
            <div className="space-y-3 border-l-2 border-emerald-200 pl-4">
              {distribution.milestoneHistory.map((m, idx) => {
                const actor =
                  m.changedBy && typeof m.changedBy === 'object'
                    ? `${m.changedBy.name} (${m.changedBy.role})`
                    : m.role || 'System';
                return (
                  <div key={`${m.status}-${idx}`} className="text-xs">
                    <div className="flex items-center gap-2">
                      <StatusBadge status={m.status} />
                      <span className="text-slate-400">
                        {new Date(m.changedAt).toLocaleString()}
                      </span>
                    </div>
                    {m.note ? <p className="mt-1 text-slate-700">{m.note}</p> : null}
                    <p className="mt-0.5 text-[11px] text-slate-400">Updated by {actor}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
