import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, Eye, MapPin, Package, Search, Sparkles } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DonationDetailModal } from '@/components/donations/DonationDetailModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { DONATION_CATEGORIES } from '@/config/constants';
import { useAuth } from '@/context/AuthContext';
import { useSocketEvent } from '@/context/SocketContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { createRequest, fetchCategories, fetchDonations } from '@/services/dashboard.service';
import type { Donation, PaginationMeta } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function NgoBrowseResourcesPage() {
  const { ngo } = useAuth();
  const { addToast } = useToast();

  const [donations, setDonations] = useState<Donation[]>([]);
  const [categories, setCategories] = useState<string[]>([...DONATION_CATEGORIES]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 9,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [sortOption, setSortOption] = useState('createdAt:desc');
  const [expiringSoon, setExpiringSoon] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [detailId, setDetailId] = useState<string | null>(null);
  const [requestTarget, setRequestTarget] = useState<Donation | null>(null);
  const [requestedQty, setRequestedQty] = useState(1);
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isVerifiedNgo = ngo?.verificationStatus === 'verified';

  useEffect(() => {
    fetchCategories()
      .then((list) => {
        if (list.length > 0) setCategories(list.map((c) => c.name));
      })
      .catch(() => undefined);
  }, []);

  const loadAvailable = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [sortBy, sortOrder] = sortOption.split(':') as [string, 'asc' | 'desc'];
      const res = await fetchDonations({
        page,
        limit: 9,
        q: search || undefined,
        category,
        expiringSoon: expiringSoon || undefined,
        sortBy,
        sortOrder,
      });
      setDonations(res.donations);
      setPagination(res.pagination);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, search, category, sortOption, expiringSoon, addToast]);

  useEffect(() => {
    void loadAvailable();
  }, [loadAvailable]);

  useSocketEvent('donation:updated', () => {
    void loadAvailable(true);
  });

  const openRequestModal = (item: Donation) => {
    setRequestTarget(item);
    setRequestedQty(Math.min(1, item.remainingQuantity));
    setPurpose('');
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget) return;
    setSubmitting(true);
    try {
      await createRequest({
        donationId: requestTarget._id,
        requestedQuantity: requestedQty,
        purpose,
      });
      addToast({
        variant: 'success',
        title: 'Request submitted',
        description: 'Awaiting administrator approval and stock allocation.',
      });
      setRequestTarget(null);
      await loadAvailable();
    } catch (err) {
      addToast({ variant: 'error', title: 'Request failed', description: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Browse Available Resources"
      subtitle="Search approved donations and submit verified allocation requests"
      actions={
        <Link to="/ngo/ai">
          <Button variant="outline" size="sm">
            <Sparkles className="h-4 w-4 text-emerald-600" />
            AI Smart Match
          </Button>
        </Link>
      }
    >
      <Card className="mb-6">
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search item or pickup city..."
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
            value={sortOption}
            onChange={(e) => {
              setPage(1);
              setSortOption(e.target.value);
            }}
          >
            <option value="createdAt:desc">Newest Listed</option>
            <option value="expiryDate:asc">Prioritize Soonest Expiry</option>
            <option value="remainingQuantity:desc">Highest Available Qty</option>
          </Select>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-medium text-navy-900">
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
        </CardContent>
      </Card>

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
          <Skeleton className="h-56 w-full rounded-xl" />
        </div>
      ) : donations.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No available resources match your search"
          description="Check back soon or adjust your category and expiry filters to see other approved donations."
        />
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {donations.map((item) => (
              <Card key={item._id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Badge variant="slate">{item.category}</Badge>
                    <StatusBadge status={item.status} />
                  </div>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription className="line-clamp-2 pt-1">
                    {item.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5 text-xs text-slate-600">
                    <p className="font-semibold text-navy-900">
                      Available: {item.remainingQuantity} / {item.totalQuantity} {item.unit} (
                      {item.condition})
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" />
                      {item.pickupLocation}
                    </p>
                    {item.expiryDate ? (
                      <p className="flex items-center gap-1.5 text-amber-700">
                        <Calendar className="h-3.5 w-3.5" />
                        Expires {new Date(item.expiryDate).toLocaleDateString()}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailId(item._id)}
                      aria-label={`Details for ${item.title}`}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="emerald"
                      className="flex-1"
                      disabled={!isVerifiedNgo || item.remainingQuantity < 1}
                      onClick={() => openRequestModal(item)}
                    >
                      {isVerifiedNgo ? 'Request Resource' : 'Verification Required'}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="mt-6 flex items-center justify-between text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} available)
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

      <DonationDetailModal donationId={detailId} onClose={() => setDetailId(null)} />

      <Modal
        open={Boolean(requestTarget)}
        onClose={() => setRequestTarget(null)}
        title={`Request: ${requestTarget?.title ?? ''}`}
        description={`Available stock: ${requestTarget?.remainingQuantity ?? 0} ${requestTarget?.unit ?? ''}`}
      >
        <form onSubmit={handleSubmitRequest} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="req-qty">Requested Quantity</Label>
            <Input
              id="req-qty"
              type="number"
              min={1}
              max={requestTarget?.remainingQuantity ?? 1}
              value={requestedQty}
              onChange={(e) => setRequestedQty(Number(e.target.value))}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="req-purpose">Distribution Purpose & Beneficiary Plan</Label>
            <Textarea
              id="req-purpose"
              placeholder="Explain where and how these resources will be distributed..."
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              minLength={5}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRequestTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Request'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
