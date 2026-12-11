import { Navigate, Route, Routes } from 'react-router-dom';
import { AdminAnalyticsPage } from '@/pages/admin/AdminAnalyticsPage';
import { AdminCategoriesPage } from '@/pages/admin/AdminCategoriesPage';
import { AdminDonationsPage } from '@/pages/admin/AdminDonationsPage';
import { AdminOverviewPage } from '@/pages/admin/AdminOverviewPage';
import { AdminRequestsDistributionsPage } from '@/pages/admin/AdminRequestsDistributionsPage';
import { AdminUsersNgosPage } from '@/pages/admin/AdminUsersNgosPage';
import { DonorAnalyticsPage } from '@/pages/donor/DonorAnalyticsPage';
import { DonorDonationsPage } from '@/pages/donor/DonorDonationsPage';
import { DonorOverviewPage } from '@/pages/donor/DonorOverviewPage';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { NgoAnalyticsPage } from '@/pages/ngo/NgoAnalyticsPage';
import { NgoBrowseResourcesPage } from '@/pages/ngo/NgoBrowseResourcesPage';
import { NgoOverviewPage } from '@/pages/ngo/NgoOverviewPage';
import { NgoRequestsDistributionsPage } from '@/pages/ngo/NgoRequestsDistributionsPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { AiWorkspacePage } from '@/pages/shared/AiWorkspacePage';
import { NotificationsPage } from '@/pages/shared/NotificationsPage';
import { ProfilePage } from '@/pages/shared/ProfilePage';
import { ProtectedRoute } from '@/routes/ProtectedRoute';

export function AppRouter() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
        <Route path="/admin" element={<AdminOverviewPage />} />
        <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
        <Route path="/admin/users-ngos" element={<AdminUsersNgosPage />} />
        <Route path="/admin/donations" element={<AdminDonationsPage />} />
        <Route path="/admin/categories" element={<AdminCategoriesPage />} />
        <Route path="/admin/operations" element={<AdminRequestsDistributionsPage />} />
        <Route path="/admin/ai" element={<AiWorkspacePage />} />
        <Route path="/admin/notifications" element={<NotificationsPage />} />
        <Route path="/admin/profile" element={<ProfilePage />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['donor']} />}>
        <Route path="/donor" element={<DonorOverviewPage />} />
        <Route path="/donor/analytics" element={<DonorAnalyticsPage />} />
        <Route path="/donor/donations" element={<DonorDonationsPage />} />
        <Route path="/donor/ai" element={<AiWorkspacePage />} />
        <Route path="/donor/notifications" element={<NotificationsPage />} />
        <Route path="/donor/profile" element={<ProfilePage />} />
      </Route>

      <Route element={<ProtectedRoute allowedRoles={['ngo']} />}>
        <Route path="/ngo" element={<NgoOverviewPage />} />
        <Route path="/ngo/analytics" element={<NgoAnalyticsPage />} />
        <Route path="/ngo/resources" element={<NgoBrowseResourcesPage />} />
        <Route path="/ngo/distributions" element={<NgoRequestsDistributionsPage />} />
        <Route path="/ngo/ai" element={<AiWorkspacePage />} />
        <Route path="/ngo/notifications" element={<NotificationsPage />} />
        <Route path="/ngo/profile" element={<ProfilePage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
