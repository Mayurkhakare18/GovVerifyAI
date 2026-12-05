/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, useEffect } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider } from './contexts/LanguageContext';
import { RouterProvider, useRouter } from './contexts/RouterContext';
import { LandingPage } from './components/landing/LandingPage';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DashboardLayout } from './components/dashboard/DashboardLayout';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';

// Lazy-loaded Authenticated Dashboard Views
const DashboardOverview = React.lazy(() =>
  import('./components/dashboard/DashboardOverview').then((m) => ({
    default: m.DashboardOverview,
  }))
);

const VerificationWorkspace = React.lazy(() =>
  import('./components/dashboard/VerificationWorkspace').then((m) => ({
    default: m.VerificationWorkspace,
  }))
);

const VerificationHistory = React.lazy(() =>
  import('./components/dashboard/VerificationHistory').then((m) => ({
    default: m.VerificationHistory,
  }))
);

const VerificationResultDetail = React.lazy(() =>
  import('./components/dashboard/VerificationResultDetail').then((m) => ({
    default: m.VerificationResultDetail,
  }))
);

const SourcesAndEvidence = React.lazy(() =>
  import('./components/dashboard/SourcesAndEvidence').then((m) => ({
    default: m.SourcesAndEvidence,
  }))
);

const ProfileSettings = React.lazy(() =>
  import('./components/dashboard/ProfileSettings').then((m) => ({
    default: m.ProfileSettings,
  }))
);

const SchemesPortalPage = React.lazy(() =>
  import('./components/schemes/SchemesPortalPage').then((m) => ({
    default: m.SchemesPortalPage,
  }))
);

const SchemeDetailPage = React.lazy(() =>
  import('./components/schemes/SchemeDetailPage').then((m) => ({
    default: m.SchemeDetailPage,
  }))
);

const AdminSchemeGovernancePanel = React.lazy(() =>
  import('./components/schemes/AdminSchemeGovernancePanel').then((m) => ({
    default: m.AdminSchemeGovernancePanel,
  }))
);

const NotificationsCenterPage = React.lazy(() =>
  import('./components/notifications/NotificationsCenterPage').then((m) => ({
    default: m.NotificationsCenterPage,
  }))
);

const DashboardLoadingSkeleton = () => (
  <div className="space-y-6 max-w-7xl mx-auto py-4">
    <div className="h-8 w-48 bg-slate-200 rounded-lg animate-pulse" />
    <div className="h-36 bg-white border border-[#E4E7EC] rounded-2xl animate-pulse" />
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {[1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="h-28 bg-white border border-[#E4E7EC] rounded-2xl animate-pulse"
        />
      ))}
    </div>
    <div className="h-64 bg-white border border-[#E4E7EC] rounded-2xl animate-pulse" />
  </div>
);

function AppRouter() {
  const { currentPath, params, navigate } = useRouter();
  const { isAuthenticated } = useAuth();

  // When citizen logs in or visits root while authenticated, enter directly inside the dashboard
  useEffect(() => {
    if (isAuthenticated && currentPath === '/') {
      navigate('/app', { replace: true });
    }
  }, [isAuthenticated, currentPath, navigate]);

  // ============================================================================
  // Citizen Notification Center Route (/notifications)
  // ============================================================================
  if (currentPath === '/notifications') {
    return (
      <ProtectedRoute>
        <DashboardLayout>
          <Suspense fallback={<DashboardLoadingSkeleton />}>
            <NotificationsCenterPage />
          </Suspense>
        </DashboardLayout>
      </ProtectedRoute>
    );
  }

  // ============================================================================
  // Government Schemes Discovery Portal Routes (/schemes, /schemes/:schemeId, /schemes/admin)
  // ============================================================================
  if (currentPath === '/schemes' || currentPath.startsWith('/schemes/')) {
    let portalView: React.ReactNode = <SchemesPortalPage />;

    if (currentPath === '/schemes/admin') {
      portalView = <AdminSchemeGovernancePanel />;
    } else if (params.schemeId) {
      portalView = <SchemeDetailPage schemeId={params.schemeId} />;
    } else if (currentPath.startsWith('/schemes/') && currentPath.slice('/schemes/'.length).trim()) {
      const slugOrId = decodeURIComponent(currentPath.slice('/schemes/'.length).split('/')[0]);
      portalView = <SchemeDetailPage schemeId={slugOrId} />;
    }

    if (isAuthenticated) {
      return (
        <DashboardLayout>
          <Suspense fallback={<DashboardLoadingSkeleton />}>
            {portalView}
          </Suspense>
        </DashboardLayout>
      );
    }

    return (
      <div className="min-h-screen flex flex-col bg-[#F7F9FC] text-brand-navy">
        <Navbar />
        <main className="flex-1">
          <Suspense fallback={<DashboardLoadingSkeleton />}>
            {portalView}
          </Suspense>
        </main>
        <Footer />
      </div>
    );
  }

  // ============================================================================
  // Authenticated Application Routes (/app, /app/*)
  // ============================================================================
  if (currentPath === '/app' || currentPath.startsWith('/app/')) {
    let dashboardContent = <DashboardOverview />;

    if (currentPath === '/app/verify') {
      dashboardContent = <VerificationWorkspace />;
    } else if (currentPath.startsWith('/app/history/')) {
      dashboardContent = <VerificationResultDetail />;
    } else if (currentPath === '/app/history') {
      dashboardContent = <VerificationHistory />;
    } else if (currentPath === '/app/sources') {
      dashboardContent = <SourcesAndEvidence />;
    } else if (currentPath === '/app/profile') {
      dashboardContent = <ProfileSettings />;
    }

    return (
      <ProtectedRoute>
        <DashboardLayout>
          <Suspense fallback={<DashboardLoadingSkeleton />}>
            {dashboardContent}
          </Suspense>
        </DashboardLayout>
      </ProtectedRoute>
    );
  }

  // ============================================================================
  // Public Marketing & Sovereign Intake Landing Page (/)
  // ============================================================================
  return <LandingPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <LanguageProvider>
        <RouterProvider>
          <AppRouter />
        </RouterProvider>
      </LanguageProvider>
    </AuthProvider>
  );
}
