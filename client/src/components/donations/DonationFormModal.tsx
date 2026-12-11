import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Sparkles, Trash2 } from 'lucide-react';
import { z } from 'zod';
import { FileUploadField } from '@/components/common/FileUploadField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { DONATION_CATEGORIES } from '@/config/constants';
import { useToast } from '@/context/ToastContext';
import { suggestDonationCategory } from '@/services/ai.service';
import { resolveFileUrl } from '@/services/api';
import {
  createDonation,
  deleteUploadedDocument,
  fetchCategories,
  updateDonation,
  uploadDonationImages,
} from '@/services/dashboard.service';
import type { Donation, ResourceCategoryItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

const donationSchema = z.object({
  category: z.string().trim().min(2, 'Category is required').max(80),
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(1500),
  totalQuantity: z.number({ message: 'Quantity must be a number' }).int().min(1, 'Quantity must be at least 1'),
  unit: z.string().trim().min(1, 'Unit is required').max(30),
  condition: z.enum(['New', 'Like New', 'Good', 'Fair']),
  expiryDate: z.string().optional(),
  pickupLocation: z.string().trim().min(5, 'Pickup location must be at least 5 characters').max(250),
});

type DonationFormValues = z.infer<typeof donationSchema>;

interface DonationFormModalProps {
  open: boolean;
  onClose: () => void;
  editingDonation: Donation | null;
  onSuccess: () => Promise<void> | void;
}

export function DonationFormModal({
  open,
  onClose,
  editingDonation,
  onSuccess,
}: DonationFormModalProps) {
  const { addToast } = useToast();
  const [categories, setCategories] = useState<ResourceCategoryItem[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [existingImages, setExistingImages] = useState<Donation['images']>([]);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [suggestingCategory, setSuggestingCategory] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<DonationFormValues>({
    resolver: zodResolver(donationSchema),
    defaultValues: {
      category: 'Food',
      title: '',
      description: '',
      totalQuantity: 10,
      unit: 'units',
      condition: 'Good',
      expiryDate: '',
      pickupLocation: '',
    },
  });

  useEffect(() => {
    if (!open) return;
    fetchCategories()
      .then((list) => setCategories(list))
      .catch(() => undefined);
  }, [open]);

  useEffect(() => {
    setSelectedFiles([]);
    setUploadProgress(null);
    if (editingDonation) {
      setExistingImages(editingDonation.images || []);
      reset({
        category: editingDonation.category,
        title: editingDonation.title,
        description: editingDonation.description,
        totalQuantity: editingDonation.totalQuantity,
        unit: editingDonation.unit,
        condition: editingDonation.condition,
        expiryDate: editingDonation.expiryDate
          ? new Date(editingDonation.expiryDate).toISOString().slice(0, 10)
          : '',
        pickupLocation: editingDonation.pickupLocation,
      });
    } else {
      setExistingImages([]);
      reset({
        category: 'Food',
        title: '',
        description: '',
        totalQuantity: 10,
        unit: 'units',
        condition: 'Good',
        expiryDate: '',
        pickupLocation: '',
      });
    }
  }, [editingDonation, open, reset]);

  const selectedCategoryName = watch('category');
  const selectedCategoryMeta = categories.find((c) => c.name === selectedCategoryName);
  const categoryOptions =
    categories.length > 0 ? categories.map((c) => c.name) : [...DONATION_CATEGORIES];

  const handleRemoveExistingImage = async (documentId?: string) => {
    if (!documentId) return;
    try {
      await deleteUploadedDocument(documentId);
      setExistingImages((prev) => prev.filter((img) => img.documentId !== documentId));
      addToast({ variant: 'success', title: 'Image removed' });
      await onSuccess();
    } catch (err) {
      addToast({ variant: 'error', title: 'Remove failed', description: getApiErrorMessage(err) });
    }
  };

  const onSubmit = async (values: DonationFormValues) => {
    try {
      let savedDonation: Donation;
      if (editingDonation) {
        savedDonation = await updateDonation(editingDonation._id, values);
      } else {
        savedDonation = await createDonation(values);
      }

      if (selectedFiles.length > 0) {
        setUploadProgress(5);
        await uploadDonationImages(savedDonation._id, selectedFiles, setUploadProgress);
      }

      addToast({
        variant: 'success',
        title: editingDonation ? 'Donation updated' : 'Donation submitted',
        description: editingDonation
          ? undefined
          : 'Pending administrator review before becoming Available to NGOs.',
      });

      await onSuccess();
      onClose();
    } catch (err) {
      addToast({ variant: 'error', title: 'Save failed', description: getApiErrorMessage(err) });
    } finally {
      setUploadProgress(null);
    }
  };

  const handleAiSuggestCategory = async () => {
    const titleVal = watch('title')?.trim();
    const descVal = watch('description')?.trim() || '';
    if (!titleVal || titleVal.length < 2) {
      addToast({
        variant: 'info',
        title: 'Enter a resource title first',
        description: 'Provide a resource name so AI can suggest the best category.',
      });
      return;
    }
    setSuggestingCategory(true);
    try {
      const suggestion = await suggestDonationCategory(titleVal, descVal);
      setValue('category', suggestion.suggestedCategory);
      addToast({
        variant: 'success',
        title: `Suggested: ${suggestion.suggestedCategory}`,
        description: suggestion.reason,
      });
    } catch (err) {
      addToast({
        variant: 'error',
        title: 'AI Suggestion Unavailable',
        description: getApiErrorMessage(err),
      });
    } finally {
      setSuggestingCategory(false);
    }
  };

  const remainingSlots = Math.max(0, 4 - existingImages.length);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingDonation ? 'Edit Donation Listing' : 'Create New Donation'}
      description={
        editingDonation
          ? 'Update details or manage attached photos for this donation.'
          : 'Provide accurate resource quantity, condition, photos, and pickup address.'
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="don-category">Category</Label>
              <button
                type="button"
                onClick={handleAiSuggestCategory}
                disabled={suggestingCategory}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" />
                {suggestingCategory ? 'Suggesting...' : 'AI Suggest'}
              </button>
            </div>
            <Select id="don-category" {...register('category')}>
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="don-condition">Condition</Label>
            <Select id="don-condition" {...register('condition')}>
              <option value="New">New</option>
              <option value="Like New">Like New</option>
              <option value="Good">Good</option>
              <option value="Fair">Fair</option>
            </Select>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="don-title">Resource Name</Label>
          <Input
            id="don-title"
            placeholder="e.g., Packaged Rice & Lentil Kits"
            {...register('title')}
          />
          {errors.title ? <p className="text-xs text-red-600">{errors.title.message}</p> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="don-desc">Description</Label>
          <Textarea
            id="don-desc"
            placeholder="Describe packaging, contents, or special handling..."
            {...register('description')}
          />
          {errors.description ? (
            <p className="text-xs text-red-600">{errors.description.message}</p>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="don-qty">Quantity</Label>
            <Input id="don-qty" type="number" min={1} {...register('totalQuantity', { valueAsNumber: true })} />
            {errors.totalQuantity ? (
              <p className="text-xs text-red-600">{errors.totalQuantity.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="don-unit">Unit</Label>
            <Input id="don-unit" placeholder="boxes / kg / units" {...register('unit')} />
            {errors.unit ? <p className="text-xs text-red-600">{errors.unit.message}</p> : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="don-expiry">
              Expiry Date {selectedCategoryMeta?.requiresExpiry ? '(Recommended)' : '(Optional)'}
            </Label>
            <Input
              id="don-expiry"
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              {...register('expiryDate')}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="don-pickup">Pickup Location</Label>
          <Input
            id="don-pickup"
            placeholder="Street address, landmark, city"
            {...register('pickupLocation')}
          />
          {errors.pickupLocation ? (
            <p className="text-xs text-red-600">{errors.pickupLocation.message}</p>
          ) : null}
        </div>

        {existingImages.length > 0 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-navy-900">Uploaded Photos</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {existingImages.map((img, idx) => (
                <div
                  key={`${img.url}-${idx}`}
                  className="group relative overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                >
                  <img
                    src={resolveFileUrl(img.url)}
                    alt={`Donation photo ${idx + 1}`}
                    className="h-20 w-full object-cover"
                  />
                  {img.documentId ? (
                    <button
                      type="button"
                      onClick={() => handleRemoveExistingImage(img.documentId)}
                      className="absolute right-1 top-1 rounded bg-white/90 p-1 text-red-600 shadow-sm hover:bg-white"
                      aria-label="Remove image"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {remainingSlots > 0 ? (
          <FileUploadField
            accept="image"
            multiple
            maxFiles={remainingSlots}
            selectedFiles={selectedFiles}
            onFilesChange={setSelectedFiles}
            uploadProgress={uploadProgress}
            label={`Donation Images (${remainingSlots} slot${remainingSlots === 1 ? '' : 's'} left)`}
          />
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="emerald" disabled={isSubmitting}>
            {isSubmitting
              ? 'Saving...'
              : editingDonation
                ? 'Save Changes'
                : 'Submit Donation'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
