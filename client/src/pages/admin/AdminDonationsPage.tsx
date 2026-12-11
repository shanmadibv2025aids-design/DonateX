import { useCallback, useEffect, useState } from 'react';
import { Eye, Package, Search } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DonationDetailModal } from '@/components/donations/DonationDetailModal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { DONATION_CATEGORIES, DONATION_STATUSES } from '@/config/constants';
import { useSocketEvent } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  fetchCategories,
  fetchDonations,
  reviewAdminDonation,
} from '@/services/dashboard.service';
import type { Donation, PaginationMeta } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function AdminDonationsPage() {
  const { addToast } = useToast();
  const [donations, setDonations] = useState<Donation[]>([]);
  const [categories, setCategories] = useState<string[]>([...DONATION_CATEGORIES]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [sortOption, setSortOption] = useState('createdAt:desc');
  const [expiringSoon, setExpiringSoon] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<Donation | null>(null);
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchCategories(true)
      .then((list) => {
        if (list.length > 0) setCategories(list.map((c) => c.name));
      })
      .catch(() => undefined);
  }, []);

  const loadDonations = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sortBy, sortOrder] = sortOption.split(':') as [string, 'asc' | 'desc'];
      const res = await fetchDonations({
        page,
        limit: 10,
        q: search || undefined,
        category,
        status,
        expiringSoon: expiringSoon || undefined,
        sortBy,
        sortOrder,
      });
      setDonations(res.donations);
      setPagination(res.pagination);
    } catch (err) {
      addToast({ variant: 'error', title: 'Failed to load donations', description: getApiErrorMessage(err) });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, search, category, status, sortOption, expiringSoon, addToast]);

  useEffect(() => {
    void loadDonations();
  }, [loadDonations]);

  useSocketEvent('donation:updated', () => {
    void loadDonations(true);
  });

  const handleOpenReview = (item: Donation, defaultDecision: 'approve' | 'reject') => {
    setReviewTarget(item);
    setDecision(defaultDecision);
    setNotes('');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSubmitting(true);
    try {
      await reviewAdminDonation(reviewTarget._id, {
        decision,
        notes: notes || undefined,
      });
      addToast({
        variant: 'success',
        title: decision === 'approve' ? 'Donation approved and listed' : 'Donation rejected',
      });
      setReviewTarget(null);
      await loadDonations();
    } catch (err) {
      addToast({ variant: 'error', title: 'Review failed', description: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Donation Monitoring"
      subtitle="Review pending submissions, inspect lifecycle history, and filter inventory"
    >
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle>All Platform Donations</CardTitle>
              <CardDescription>{pagination.total} matching records in MongoDB</CardDescription>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-navy-900">
              <input
                type="checkbox"
                checked={expiringSoon}
                onChange={(e) => {
                  setPage(1);
                  setExpiringSoon(e.target.checked);
                }}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
              />
              Expiring within 7 days
            </label>
          </div>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search title or location..."
                className="pl-9"
              />
            </div>
            <Select
              value={category}
              onChange={(e) => {
                setPage(1);
                setCategory(e.target.value);
              }}
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
            <Select
              value={status}
              onChange={(e) => {
                setPage(1);
                setStatus(e.target.value);
              }}
            >
              <option value="all">All Statuses</option>
              {DONATION_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
            <Select
              value={sortOption}
              onChange={(e) => {
                setPage(1);
                setSortOption(e.target.value);
              }}
            >
              <option value="createdAt:desc">Newest First</option>
              <option value="createdAt:asc">Oldest First</option>
              <option value="expiryDate:asc">Soonest Expiry</option>
              <option value="remainingQuantity:desc">Highest Remaining Qty</option>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <Skeleton className="h-56 w-full rounded-xl" />
          ) : donations.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No donations match your criteria"
              description="Adjust your search, expiry, or category/status filters to view other donation records."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">Resource</th>
                      <th className="pb-3 pr-4">Category</th>
                      <th className="pb-3 pr-4">Donor</th>
                      <th className="pb-3 pr-4">Stock</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {donations.map((d) => {
                      const donorObj = typeof d.donor === 'object' ? d.donor : null;
                      return (
                        <tr key={d._id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 pr-4">
                            <p className="font-semibold text-navy-900">{d.title}</p>
                            <p className="text-xs text-slate-500">{d.pickupLocation}</p>
                          </td>
                          <td className="py-3.5 pr-4 text-xs text-slate-700">{d.category}</td>
                          <td className="py-3.5 pr-4 text-xs text-slate-600">
                            {donorObj ? donorObj.name : 'Donor'}
                          </td>
                          <td className="py-3.5 pr-4 text-xs font-medium text-navy-900">
                            {d.remainingQuantity} / {d.totalQuantity} {d.unit}
                          </td>
                          <td className="py-3.5 pr-4">
                            <StatusBadge status={d.status} />
                          </td>
                          <td className="py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setDetailId(d._id)}
                                aria-label={`Inspect ${d.title}`}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Inspect
                              </Button>
                              {d.status === 'Pending' ? (
                                <>
                                  <Button
                                    size="sm"
                                    variant="emerald"
                                    onClick={() => handleOpenReview(d, 'approve')}
                                  >
                                    Approve
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleOpenReview(d, 'reject')}
                                  >
                                    Reject
                                  </Button>
                                </>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
                <span>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <DonationDetailModal
        donationId={detailId}
        onClose={() => setDetailId(null)}
        onUpdated={loadDonations}
      />

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Review Donation: ${reviewTarget?.title ?? ''}`}
        description="Approved donations become immediately Available to verified NGOs."
      >
        <form onSubmit={handleReviewSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="don-decision">Decision</Label>
            <Select
              id="don-decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value as 'approve' | 'reject')}
            >
              <option value="approve">Approve & Make Available</option>
              <option value="reject">Reject Donation</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="don-notes">Review Notes (Optional)</Label>
            <Textarea
              id="don-notes"
              placeholder="Provide quality or compliance notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
              {submitting ? 'Submitting...' : decision === 'approve' ? 'Approve' : 'Reject'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
