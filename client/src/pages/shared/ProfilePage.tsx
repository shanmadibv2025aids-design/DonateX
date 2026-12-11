import { ProfileSettingsPanel } from '@/components/common/ProfileSettingsPanel';
import { DashboardLayout } from '@/layouts/DashboardLayout';

export function ProfilePage() {
  return (
    <DashboardLayout
      title="Profile & Account Settings"
      subtitle="Manage your DonateX contact information and organization profile"
    >
      <ProfileSettingsPanel />
    </DashboardLayout>
  );
}
