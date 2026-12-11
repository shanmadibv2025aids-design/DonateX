import { NotificationPanel } from '@/components/common/NotificationPanel';
import { DashboardLayout } from '@/layouts/DashboardLayout';

export function NotificationsPage() {
  return (
    <DashboardLayout
      title="Notifications"
      subtitle="Real-time operational updates and approval alerts"
    >
      <NotificationPanel />
    </DashboardLayout>
  );
}
