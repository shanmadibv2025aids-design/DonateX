import { useCallback, useEffect, useState } from 'react';
import { Eye, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DonationDetailModal } from '@/components/donations/DonationDetailModal';
import { DonationFormModal } from '@/components/donations/DonationFormModal';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { DONATION_CATEGORIES, DONATION_STATUSES } from '@/config/constants';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { useSocketEvent } from '@/context/SocketContext';
import {
  deleteDonation,
  fetchCategories,
  fetchDonations,
  fetchRequests,
} from '@/services/dashboard.service';
import type { Donation, DonationRequestItem, PaginationMeta } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function DonorDonationsPage() {
  const { addToast } = useToast();
  const [donations, setDonations] = useState<Donation[]>([]);
  const [categories, setCategories] = useState<string[]>([...DONATION_CATEGORIES]);
  const [requests, setRequests] = useState<DonationRequestItem[]>([]);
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
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDonation, setEditingDonation] = useState<Donation | null>(null);

  useEffect(() => {
    fetchCategories()
      .then((list) => {
        if (list.length > 0) setCategories(list.map((c) => c.name));
      })
      .catch(() => undefined);
  }, []);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sortBy, sortOrder] = sortOption.split(':') as [string, 'asc' | 'desc'];
      const [donRes, reqList] = await Promise.all([
        fetchDonations({
          page,
          limit: 10,
          q: search || undefined,
          category,
          status,
          sortBy,
          sortOrder,
        }),
        fetchRequests(),
      ]);
      setDonations(donRes.donations);
      setPagination(donRes.pagination);
      setRequests(reqList);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, search, category, status, sortOption, addToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useSocketEvent('donation:updated', () => {
    void loadData(true);
  });
  useSocketEvent('request:updated', () => {
    void loadData(true);
  });

  const handleDelete = async (item: Donation) => {
    try {
      await deleteDonation(item._id);
      addToast({ variant: 'success', title: 'Donation cancelled and removed' });
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Cancel failed', description: getApiErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout
      title="My Donations"
      subtitle="Create listings, edit eligible donations, and track lifecycle history"
      actions={
        <Button
          variant="emerald"
          size="sm"
          onClick={() => {
            setEditingDonation(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New Donation
        </Button>
      }
    >
      <div className="space-y-6">
        <Card>
          <CardHeader className="space-y-4">
            <div>
              <CardTitle>Donation History</CardTitle>
              <CardDescription>{pagination.total} total donations listed</CardDescription>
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
                  placeholder="Search donations..."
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
                <option value="expiryDate:asc">Soonest Expiry</option>
                <option value="totalQuantity:desc">Highest Quantity</option>
              </Select>
            </div>
          </CardHeader>

          <CardContent>
            {loading ? (
              <Skeleton className="h-52 w-full rounded-xl" />
            ) : donations.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No donations found"
                description="Create a donation or clear your active search filters."
                action={
                  <Button
                    variant="emerald"
                    size="sm"
                    onClick={() => {
                      setEditingDonation(null);
                      setModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Create Donation
                  </Button>
                }
              />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="pb-3 pr-4">Resource</th>
                        <th className="pb-3 pr-4">Category</th>
                        <th className="pb-3 pr-4">Remaining / Total</th>
                        <th className="pb-3 pr-4">Expiry</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {donations.map((d) => {
                        const canEdit = ['Pending', 'Available', 'Approved'].includes(d.status);
                        const canDelete =
                          ['Pending', 'Available', 'Approved', 'Rejected'].includes(d.status) &&
                          d.remainingQuantity === d.totalQuantity;

                        return (
                          <tr key={d._id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 pr-4">
                              <p className="font-semibold text-navy-900">{d.title}</p>
                              <p className="text-xs text-slate-500">{d.pickupLocation}</p>
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-slate-700">{d.category}</td>
                            <td className="py-3.5 pr-4 text-xs font-medium text-navy-900">
                              {d.remainingQuantity} / {d.totalQuantity} {d.unit}
                            </td>
                            <td className="py-3.5 pr-4 text-xs text-slate-600">
                              {d.expiryDate
                                ? new Date(d.expiryDate).toLocaleDateString()
                                : 'N/A'}
                            </td>
                            <td className="py-3.5 pr-4">
                              <StatusBadge status={d.status} />
                            </td>
                            <td className="py-3.5 text-right">
                              <div className="inline-flex gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setDetailId(d._id)}
                                  aria-label={`View timeline for ${d.title}`}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                {canEdit ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setEditingDonation(d);
                                      setModalOpen(true);
                                    }}
                                    aria-label={`Edit ${d.title}`}
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                ) : null}
                                {canDelete ? (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => handleDelete(d)}
                                    aria-label={`Cancel ${d.title}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-red-600" />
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

        {/* NGO Requests on Donor's Donations */}
        <Card>
          <CardHeader>
            <CardTitle>NGO Requests & Allocation Updates</CardTitle>
            <CardDescription>Verified NGOs requesting quantities from your donations</CardDescription>
          </CardHeader>
          <CardContent>
            {requests.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No NGO requests yet"
                description="Once your donations are approved and Available, verified NGOs can request quantities."
              />
            ) : (
              <div className="space-y-3">
                {requests.map((req) => {
                  const ngo = typeof req.ngo === 'object' ? req.ngo : null;
                  const donation = typeof req.donation === 'object' ? req.donation : null;
                  return (
                    <div
                      key={req._id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <p className="text-sm font-semibold text-navy-900">
                          {ngo?.organizationName ?? 'NGO'} requested {req.requestedQuantity}{' '}
                          {donation?.unit ?? 'units'} of {donation?.title ?? 'resource'}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600">{req.purpose}</p>
                      </div>
                      <StatusBadge status={req.status} />
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <DonationDetailModal
        donationId={detailId}
        onClose={() => setDetailId(null)}
        onUpdated={loadData}
      />

      <DonationFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingDonation={editingDonation}
        onSuccess={loadData}
      />
    </DashboardLayout>
  );
}
