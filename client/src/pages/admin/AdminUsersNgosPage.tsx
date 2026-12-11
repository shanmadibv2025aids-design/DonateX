import { useCallback, useEffect, useState } from 'react';
import { Building2, ExternalLink, FileText, Search, ShieldAlert, Users } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { resolveFileUrl } from '@/services/api';
import {
  fetchAdminNgos,
  fetchAdminUsers,
  updateAdminUserStatus,
  verifyAdminNgo,
} from '@/services/dashboard.service';
import type { NgoProfile, NgoVerificationStatus, User } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function AdminUsersNgosPage() {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [activeTab, setActiveTab] = useState<'ngos' | 'users'>('ngos');
  const [ngos, setNgos] = useState<NgoProfile[]>([]);
  const [ngoFilter, setNgoFilter] = useState('all');
  const [users, setUsers] = useState<User[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [reviewTarget, setReviewTarget] = useState<NgoProfile | null>(null);
  const [reviewStatus, setReviewStatus] = useState<NgoVerificationStatus>('verified');
  const [reviewNotes, setReviewNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [ngoList, userList] = await Promise.all([
        fetchAdminNgos(ngoFilter),
        fetchAdminUsers({
          role: roleFilter === 'all' ? undefined : roleFilter,
          q: userSearch || undefined,
        }),
      ]);
      setNgos(ngoList);
      setUsers(userList);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [ngoFilter, roleFilter, userSearch, addToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleUserToggle = async (target: User) => {
    try {
      await updateAdminUserStatus(target._id, !target.isActive);
      addToast({
        variant: 'success',
        title: `User ${target.isActive ? 'deactivated' : 'activated'}`,
      });
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Update failed', description: getApiErrorMessage(err) });
    }
  };

  const handleOpenReview = (ngo: NgoProfile, defaultStatus: NgoVerificationStatus) => {
    setReviewTarget(ngo);
    setReviewStatus(defaultStatus);
    setReviewNotes(ngo.verificationNotes || '');
  };

  const handleSubmitNgoReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSubmitting(true);
    try {
      await verifyAdminNgo(reviewTarget._id, {
        status: reviewStatus,
        notes: reviewNotes || undefined,
      });
      addToast({
        variant: 'success',
        title: `${reviewTarget.organizationName} marked as ${reviewStatus}`,
      });
      setReviewTarget(null);
      await loadData();
    } catch (err) {
      addToast({ variant: 'error', title: 'Verification failed', description: getApiErrorMessage(err) });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Users & NGO Verification"
      subtitle="Verify NGO registrations and manage platform account access"
    >
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <Button
          variant={activeTab === 'ngos' ? 'default' : 'outline'}
          onClick={() => setActiveTab('ngos')}
        >
          <Building2 className="h-4 w-4" />
          NGO Registrations ({ngos.length})
        </Button>
        <Button
          variant={activeTab === 'users' ? 'default' : 'outline'}
          onClick={() => setActiveTab('users')}
        >
          <Users className="h-4 w-4" />
          Platform Users ({users.length})
        </Button>
      </div>

      {activeTab === 'ngos' ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>NGO Verification Directory</CardTitle>
              <CardDescription>
                Verified NGOs are permitted to request available donations
              </CardDescription>
            </div>
            <div className="w-full sm:w-48">
              <Select value={ngoFilter} onChange={(e) => setNgoFilter(e.target.value)}>
                <option value="all">All Statuses</option>
                <option value="pending">Pending</option>
                <option value="verified">Verified</option>
                <option value="rejected">Rejected</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : ngos.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No NGO profiles found"
                description="No NGO registrations match the selected verification status."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">Organization</th>
                      <th className="pb-3 pr-4">Registration #</th>
                      <th className="pb-3 pr-4">Contact</th>
                      <th className="pb-3 pr-4">Documents</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ngos.map((ngo) => (
                      <tr key={ngo._id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pr-4">
                          <p className="font-semibold text-navy-900">{ngo.organizationName}</p>
                          <p className="text-xs text-slate-500">{ngo.address}</p>
                        </td>
                        <td className="py-3.5 pr-4 font-mono text-xs text-slate-700">
                          {ngo.registrationNumber}
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-600">
                          <p>{ngo.contactEmail}</p>
                          <p>{ngo.contactPhone}</p>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-600">
                          {ngo.documents && ngo.documents.length > 0 ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <FileText className="h-3.5 w-3.5" />
                              {ngo.documents.length} file{ngo.documents.length === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className="text-slate-400">None</span>
                          )}
                        </td>
                        <td className="py-3.5 pr-4">
                          <StatusBadge status={ngo.verificationStatus} />
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="emerald"
                              onClick={() => handleOpenReview(ngo, 'verified')}
                            >
                              Verify
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenReview(ngo, 'rejected')}
                            >
                              Reject
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>User Access Control</CardTitle>
              <CardDescription>Search accounts and manage active platform access</CardDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name or email..."
                  className="pl-9 sm:w-56"
                />
              </div>
              <Select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="sm:w-36"
              >
                <option value="all">All Roles</option>
                <option value="donor">Donor</option>
                <option value="ngo">NGO</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-48 w-full rounded-xl" />
            ) : users.length === 0 ? (
              <EmptyState
                icon={Users}
                title="No users match your filters"
                description="Try clearing your search query or selecting a different role filter."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="pb-3 pr-4">User</th>
                      <th className="pb-3 pr-4">Role</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 pr-4">Joined</th>
                      <th className="pb-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => (
                      <tr key={u._id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 pr-4">
                          <p className="font-semibold text-navy-900">{u.name}</p>
                          <p className="text-xs text-slate-500">{u.email}</p>
                        </td>
                        <td className="py-3.5 pr-4">
                          <Badge variant="slate" className="uppercase">
                            {u.role}
                          </Badge>
                        </td>
                        <td className="py-3.5 pr-4">
                          <Badge variant={u.isActive ? 'emerald' : 'destructive'}>
                            {u.isActive ? 'Active' : 'Deactivated'}
                          </Badge>
                        </td>
                        <td className="py-3.5 pr-4 text-xs text-slate-500">
                          {new Date(u.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3.5 text-right">
                          {currentUser?._id === u._id ? (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                              <ShieldAlert className="h-3.5 w-3.5" /> Current Admin
                            </span>
                          ) : (
                            <Button
                              size="sm"
                              variant={u.isActive ? 'outline' : 'emerald'}
                              onClick={() => handleUserToggle(u)}
                            >
                              {u.isActive ? 'Deactivate' : 'Activate'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Review NGO: ${reviewTarget?.organizationName ?? ''}`}
        description={`Registration # ${reviewTarget?.registrationNumber ?? ''}`}
      >
        <form onSubmit={handleSubmitNgoReview} className="space-y-4">
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Submitted Verification Documents
            </p>
            {reviewTarget?.documents && reviewTarget.documents.length > 0 ? (
              <div className="space-y-1.5">
                {reviewTarget.documents.map((doc) => (
                  <a
                    key={doc._id}
                    href={resolveFileUrl(doc.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-navy-900 hover:border-emerald-300 hover:text-emerald-700"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span className="truncate">{doc.originalName}</span>
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No verification documents uploaded yet.</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ngo-decision">Verification Status</Label>
            <Select
              id="ngo-decision"
              value={reviewStatus}
              onChange={(e) => setReviewStatus(e.target.value as NgoVerificationStatus)}
            >
              <option value="verified">Verified</option>
              <option value="rejected">Rejected</option>
              <option value="pending">Pending</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ngo-review-notes">Administrator Notes</Label>
            <Textarea
              id="ngo-review-notes"
              placeholder="Document check outcome or reason..."
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setReviewTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={submitting}>
              {submitting ? 'Saving...' : 'Confirm Decision'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
