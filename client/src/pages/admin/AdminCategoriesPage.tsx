import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/context/ToastContext';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import {
  createCategory,
  deleteCategory,
  fetchCategories,
  updateCategory,
} from '@/services/dashboard.service';
import type { ResourceCategoryItem } from '@/types';
import { getApiErrorMessage } from '@/utils/error';

export function AdminCategoriesPage() {
  const { addToast } = useToast();
  const [categories, setCategories] = useState<ResourceCategoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ResourceCategoryItem | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [requiresExpiry, setRequiresExpiry] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const list = await fetchCategories(true);
      setCategories(list);
    } catch (err) {
      addToast({ variant: 'error', title: 'Load failed', description: getApiErrorMessage(err) });
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setRequiresExpiry(false);
    setModalOpen(true);
  };

  const openEdit = (cat: ResourceCategoryItem) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description || '');
    setRequiresExpiry(cat.requiresExpiry);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await updateCategory(editing._id, { name, description, requiresExpiry });
        addToast({ variant: 'success', title: 'Category updated' });
      } else {
        await createCategory({ name, description, requiresExpiry });
        addToast({ variant: 'success', title: 'Category created' });
      }
      setModalOpen(false);
      await loadCategories();
    } catch (err) {
      addToast({ variant: 'error', title: 'Save failed', description: getApiErrorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (cat: ResourceCategoryItem) => {
    try {
      await updateCategory(cat._id, { isActive: !cat.isActive });
      addToast({
        variant: 'success',
        title: `Category ${cat.isActive ? 'deactivated' : 'activated'}`,
      });
      await loadCategories();
    } catch (err) {
      addToast({ variant: 'error', title: 'Update failed', description: getApiErrorMessage(err) });
    }
  };

  const handleDelete = async (cat: ResourceCategoryItem) => {
    try {
      await deleteCategory(cat._id);
      addToast({ variant: 'success', title: 'Category deleted' });
      await loadCategories();
    } catch (err) {
      addToast({ variant: 'error', title: 'Delete failed', description: getApiErrorMessage(err) });
    }
  };

  return (
    <DashboardLayout
      title="Donation Categories"
      subtitle="Manage resource categories and expiry tracking policies"
      actions={
        <Button variant="emerald" size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Category
        </Button>
      }
    >
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Tags className="h-5 w-5 text-emerald-600" />
            Resource Categories ({categories.length})
          </CardTitle>
          <CardDescription>
            Active categories are available across Donor submission forms and NGO resource filters
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="h-48 w-full rounded-xl" />
          ) : categories.length === 0 ? (
            <EmptyState
              icon={Tags}
              title="No categories configured"
              description="Add a resource category to organize donations."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="pb-3 pr-4">Category</th>
                    <th className="pb-3 pr-4">Expiry Tracking</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((cat) => (
                    <tr key={cat._id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pr-4">
                        <p className="font-semibold text-navy-900">{cat.name}</p>
                        {cat.description ? (
                          <p className="text-xs text-slate-500">{cat.description}</p>
                        ) : null}
                      </td>
                      <td className="py-3.5 pr-4">
                        <Badge variant={cat.requiresExpiry ? 'warning' : 'slate'}>
                          {cat.requiresExpiry ? 'Recommended / Tracked' : 'Optional'}
                        </Badge>
                      </td>
                      <td className="py-3.5 pr-4">
                        <Badge variant={cat.isActive ? 'emerald' : 'destructive'}>
                          {cat.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleToggleActive(cat)}
                          >
                            {cat.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEdit(cat)}
                            aria-label={`Edit ${cat.name}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDelete(cat)}
                            aria-label={`Delete ${cat.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-600" />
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

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Category' : 'Add Resource Category'}
        description="Configure category metadata and expiry-date tracking guidance."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="cat-name">Category Name</Label>
            <Input
              id="cat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Hygiene Kits"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cat-desc">Description</Label>
            <Textarea
              id="cat-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What items belong in this category..."
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm text-navy-900">
            <input
              type="checkbox"
              checked={requiresExpiry}
              onChange={(e) => setRequiresExpiry(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
            />
            <span>Flag expiry tracking as recommended for this category</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="emerald" disabled={saving}>
              {saving ? 'Saving...' : 'Save Category'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
