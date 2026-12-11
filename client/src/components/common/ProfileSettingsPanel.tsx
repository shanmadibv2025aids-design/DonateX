import { useState } from 'react';
import { Building2, ExternalLink, FileText, ShieldCheck, Trash2, User as UserIcon } from 'lucide-react';
import { FileUploadField } from '@/components/common/FileUploadField';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { resolveFileUrl } from '@/services/api';
import {
  deleteUploadedDocument,
  updateNgoProfile,
  uploadNgoDocuments,
} from '@/services/dashboard.service';
import { getApiErrorMessage } from '@/utils/error';

export function ProfileSettingsPanel() {
  const { user, ngo, updateProfile, refreshUser } = useAuth();
  const { addToast } = useToast();

  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState(user?.address || '');
  const [savingUser, setSavingUser] = useState(false);

  const [orgName, setOrgName] = useState(ngo?.organizationName || '');
  const [contactEmail, setContactEmail] = useState(ngo?.contactEmail || '');
  const [contactPhone, setContactPhone] = useState(ngo?.contactPhone || '');
  const [ngoAddress, setNgoAddress] = useState(ngo?.address || '');
  const [website, setWebsite] = useState(ngo?.website || '');
  const [mission, setMission] = useState(ngo?.mission || '');
  const [savingNgo, setSavingNgo] = useState(false);

  const [docFiles, setDocFiles] = useState<File[]>([]);
  const [docProgress, setDocProgress] = useState<number | null>(null);
  const [uploadingDocs, setUploadingDocs] = useState(false);

  if (!user) return null;

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingUser(true);
    try {
      await updateProfile({ name, phone, address });
      addToast({ variant: 'success', title: 'Account profile saved' });
    } catch (error) {
      addToast({ variant: 'error', title: 'Update failed', description: getApiErrorMessage(error) });
    } finally {
      setSavingUser(false);
    }
  };

  const handleSaveNgo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingNgo(true);
    try {
      await updateNgoProfile({
        organizationName: orgName,
        contactEmail,
        contactPhone,
        address: ngoAddress,
        website,
        mission,
      });
      await refreshUser();
      addToast({ variant: 'success', title: 'NGO organization profile updated' });
    } catch (error) {
      addToast({ variant: 'error', title: 'Update failed', description: getApiErrorMessage(error) });
    } finally {
      setSavingNgo(false);
    }
  };

  const handleUploadNgoDocs = async () => {
    if (docFiles.length === 0) return;
    setUploadingDocs(true);
    setDocProgress(5);
    try {
      await uploadNgoDocuments(docFiles, setDocProgress);
      setDocFiles([]);
      await refreshUser();
      addToast({
        variant: 'success',
        title: 'Verification documents uploaded',
        description: 'Administrators have been notified to review your documents.',
      });
    } catch (error) {
      addToast({ variant: 'error', title: 'Upload failed', description: getApiErrorMessage(error) });
    } finally {
      setUploadingDocs(false);
      setDocProgress(null);
    }
  };

  const handleDeleteNgoDoc = async (docId: string) => {
    try {
      await deleteUploadedDocument(docId);
      await refreshUser();
      addToast({ variant: 'success', title: 'Document removed' });
    } catch (error) {
      addToast({ variant: 'error', title: 'Delete failed', description: getApiErrorMessage(error) });
    }
  };

  const ngoDocs = ngo?.documents || [];

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserIcon className="h-5 w-5 text-emerald-600" />
              Personal Account Details
            </CardTitle>
            <CardDescription>
              Manage your authenticated DonateX contact details ({user.email})
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveUser} className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-navy-900">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Role: {user.role.toUpperCase()}
                </span>
                <span className="text-slate-500">
                  Joined {new Date(user.createdAt).toLocaleDateString()}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-name">Full Name</Label>
                <Input
                  id="settings-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-phone">Phone Number</Label>
                <Input
                  id="settings-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="settings-address">Address / City</Label>
                <Input
                  id="settings-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>

              <Button type="submit" variant="emerald" disabled={savingUser}>
                {savingUser ? 'Saving...' : 'Save Account Details'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {ngo ? (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-emerald-600" />
                  NGO Organization Profile
                </CardTitle>
                <StatusBadge status={ngo.verificationStatus} />
              </div>
              <CardDescription>Registration #: {ngo.registrationNumber}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveNgo} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ngo-org-name">Organization Name</Label>
                  <Input
                    id="ngo-org-name"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    required
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="ngo-contact-email">Organization Email</Label>
                    <Input
                      id="ngo-contact-email"
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ngo-contact-phone">Organization Phone</Label>
                    <Input
                      id="ngo-contact-phone"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ngo-office-address">Registered Address</Label>
                  <Input
                    id="ngo-office-address"
                    value={ngoAddress}
                    onChange={(e) => setNgoAddress(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ngo-website">Public Website</Label>
                  <Input
                    id="ngo-website"
                    placeholder="https://example.org"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ngo-mission">Mission Statement</Label>
                  <Textarea
                    id="ngo-mission"
                    value={mission}
                    onChange={(e) => setMission(e.target.value)}
                  />
                </div>

                <Button type="submit" variant="default" disabled={savingNgo}>
                  {savingNgo ? 'Updating...' : 'Save NGO Profile'}
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>

      {ngo ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-emerald-600" />
              NGO Verification Documents
            </CardTitle>
            <CardDescription>
              Upload registration certificates, tax exemption letters, or official IDs (PDF/JPG/PNG/WEBP, max 5 MB)
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {ngoDocs.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Submitted Documents ({ngoDocs.length}/6)
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {ngoDocs.map((doc) => (
                    <div
                      key={doc._id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-xs"
                    >
                      <a
                        href={resolveFileUrl(doc.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-w-0 items-center gap-2 font-medium text-navy-900 hover:text-emerald-700"
                      >
                        <FileText className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span className="truncate">{doc.originalName}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteNgoDoc(doc._id)}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-600"
                        aria-label={`Delete ${doc.originalName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {ngoDocs.length < 6 ? (
              <div className="space-y-3">
                <FileUploadField
                  accept="document"
                  multiple
                  maxFiles={Math.min(3, 6 - ngoDocs.length)}
                  selectedFiles={docFiles}
                  onFilesChange={setDocFiles}
                  uploadProgress={docProgress}
                />
                {docFiles.length > 0 ? (
                  <Button
                    type="button"
                    variant="emerald"
                    disabled={uploadingDocs}
                    onClick={handleUploadNgoDocs}
                  >
                    {uploadingDocs ? 'Uploading...' : 'Upload Verification Documents'}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
