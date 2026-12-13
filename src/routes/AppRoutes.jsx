import { Navigate, Route, Routes } from 'react-router-dom';
import PublicLayout from '../layouts/PublicLayout';
import AuthLayout from '../layouts/AuthLayout';
import DashboardLayout from '../layouts/DashboardLayout';
import { ProtectedRoute, PublicOnlyRoute } from './ProtectedRoute';
import { ROLES } from '../utils/roles';
import LandingPage from '../pages/public/LandingPage';
import AboutPage from '../pages/public/AboutPage';
import NotFoundPage from '../pages/public/NotFoundPage';
import LoginPage from '../pages/auth/LoginPage';
import RegisterPage from '../pages/auth/RegisterPage';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage';
import EmployerDashboard from '../pages/employer/EmployerDashboard';
import AdminDashboard from '../pages/admin/AdminDashboard';
import StudentProfilePage from '../pages/student/ProfilePage';
import OrganizationProfilePage from '../pages/employer/OrganizationProfilePage';
import ManagePostingsPage from '../pages/employer/ManagePostingsPage';
import PostingFormPage from '../pages/employer/PostingFormPage';
import AccountSettingsPage from '../pages/account/AccountSettingsPage';
import UserManagementPage from '../pages/admin/UserManagementPage';
import BrowseOpportunitiesPage from '../pages/public/BrowseOpportunitiesPage';
import OpportunityDetailsPage from '../pages/public/OpportunityDetailsPage';
import StudentBrowsePage from '../pages/student/StudentBrowsePage';
import MyApplicationsPage from '../pages/student/MyApplicationsPage';
import ApplicationDetailsPage from '../pages/student/ApplicationDetailsPage';
import ApplicantsPage from '../pages/employer/ApplicantsPage';
import ApplicantDetailsPage from '../pages/employer/ApplicantDetailsPage';
import StudentNotificationsPage from '../pages/student/StudentNotificationsPage';
import EmployerNotificationsPage from '../pages/employer/EmployerNotificationsPage';
import AdminPostingsPage from '../pages/admin/AdminPostingsPage';
import AdminPostingDetailPage from '../pages/admin/AdminPostingDetailPage';
import AdminApplicationsPage from '../pages/admin/AdminApplicationsPage';
import AdminApplicationDetailsPage from '../pages/admin/AdminApplicationDetailsPage';
import ActivityLogPage from '../pages/admin/ActivityLogPage';
import SystemSettingsPage from '../pages/admin/SystemSettingsPage';
import AdminPostingForm from '../pages/employer/PostingFormPage';
import ApplyPage from '../pages/student/ApplyPage';
import StudentOpportunityPage from '../pages/student/StudentOpportunityPage';
import StaffEmployerManagementPage from '../pages/admin/StaffEmployerManagementPage';
import SavedOpportunitiesPage from '../pages/student/SavedOpportunitiesPage';
import DocumentsPage from '../pages/student/DocumentsPage';
import OrganizationsPage from '../pages/public/OrganizationsPage';
import OrganizationDetailPage from '../pages/public/OrganizationDetailPage';
import HelpPage from '../pages/public/HelpPage';
import PrivacyPage from '../pages/public/PrivacyPage';
import EmployerAnalyticsPage from '../pages/employer/AnalyticsPage';
import AdminAnalyticsPage from '../pages/admin/AdminAnalyticsPage';
import EmployerSitePage from '../pages/student/EmployerSitePage';
import EmployerApplicationsPage from '../pages/admin/EmployerApplicationsPage';
import EmployerPublicLayout from '../layouts/EmployerPublicLayout';
import EmployerLandingPage from '../pages/public/EmployerLandingPage';

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/opportunities" element={<BrowseOpportunitiesPage />} />
        <Route path="/opportunities/:id" element={<OpportunityDetailsPage />} />
        <Route path="/organizations" element={<OrganizationsPage />} />
        <Route path="/organizations/:id" element={<OrganizationDetailPage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
      </Route>

      <Route element={<EmployerPublicLayout />}>
        <Route path="/for-employers" element={<EmployerLandingPage />} />
      </Route>

      {/* One login and one registration page for every account type */}
      <Route element={<AuthLayout />}>
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute roles={[ROLES.STUDENT, ROLES.EMPLOYER]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/student/opportunities" element={<StudentBrowsePage />} />
          <Route path="/student/opportunities/:id" element={<StudentOpportunityPage />} />
          <Route path="/student/opportunities/:id/apply" element={<ApplyPage />} />
          <Route path="/student/profile" element={<StudentProfilePage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={[ROLES.STUDENT]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/student/dashboard" element={<Navigate to="/student/opportunities" replace />} />
          <Route path="/student/notifications" element={<StudentNotificationsPage />} />
          <Route path="/student/settings" element={<AccountSettingsPage />} />
          <Route path="/student/employer-site" element={<EmployerSitePage />} />
          <Route path="/student/employer-site/register" element={<EmployerSitePage register />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={[ROLES.STUDENT, ROLES.EMPLOYER]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/student/saved" element={<SavedOpportunitiesPage />} />
          <Route path="/student/documents" element={<DocumentsPage />} />
          <Route path="/student/organizations" element={<OrganizationsPage student />} />
          <Route path="/student/organizations/:id" element={<OrganizationDetailPage student />} />
          <Route path="/student/applications" element={<MyApplicationsPage />} />
          <Route path="/student/applications/:id" element={<ApplicationDetailsPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={[ROLES.EMPLOYER]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/employer/dashboard" element={<EmployerDashboard />} />
          <Route path="/employer/postings" element={<ManagePostingsPage />} />
          <Route path="/employer/postings/new" element={<PostingFormPage />} />
          <Route path="/employer/postings/:id/edit" element={<PostingFormPage />} />
          <Route path="/employer/analytics" element={<EmployerAnalyticsPage />} />
          <Route path="/employer/applicants" element={<ApplicantsPage />} />
          <Route path="/employer/applicants/:id" element={<ApplicantDetailsPage />} />
          <Route path="/employer/notifications" element={<EmployerNotificationsPage />} />
          <Route path="/employer/organization" element={<OrganizationProfilePage />} />
          <Route path="/employer/settings" element={<AccountSettingsPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={[ROLES.ADMIN]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin/users" element={<UserManagementPage title="Users" description="All registered accounts." />} />
          <Route path="/admin/employers" element={<StaffEmployerManagementPage />} />
          <Route path="/admin/employer-applications" element={<EmployerApplicationsPage />} />
          <Route path="/admin/postings" element={<AdminPostingsPage />} />
          <Route path="/admin/postings/:id" element={<AdminPostingDetailPage />} />
          <Route path="/admin/postings/:id/edit" element={<AdminPostingForm admin />} />
          <Route path="/admin/applications" element={<AdminApplicationsPage />} />
          <Route path="/admin/applications/:id" element={<AdminApplicationDetailsPage />} />
          <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
          <Route path="/admin/activity" element={<ActivityLogPage />} />
          <Route path="/admin/system" element={<SystemSettingsPage />} />
          <Route path="/admin/settings" element={<AccountSettingsPage />} />
        </Route>
      </Route>

      <Route path="/home" element={<Navigate to="/" replace />} />
      <Route element={<PublicLayout />}>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
