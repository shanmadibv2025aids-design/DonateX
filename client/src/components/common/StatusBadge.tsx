import { Badge } from '@/components/ui/badge';

const STATUS_VARIANT_MAP: Record<
  string,
  'default' | 'emerald' | 'slate' | 'warning' | 'destructive'
> = {
  Pending: 'warning',
  pending: 'warning',
  Approved: 'emerald',
  approved: 'emerald',
  Available: 'emerald',
  verified: 'emerald',
  Requested: 'slate',
  Allocated: 'default',
  'Ready for Collection': 'warning',
  Collected: 'default',
  Distributed: 'emerald',
  Rejected: 'destructive',
  rejected: 'destructive',
  cancelled: 'slate',
};

export function StatusBadge({ status }: { status: string }) {
  const variant = STATUS_VARIANT_MAP[status] ?? 'slate';
  return (
    <Badge variant={variant} className="capitalize">
      {status}
    </Badge>
  );
}
