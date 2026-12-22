import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { IntercomProvider } from './providers/IntercomProvider';
import { PostHogIdentify } from './providers/PostHogIdentify';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { ErrorBoundary } from './components/ErrorBoundary';
import { NavigationGuard } from './components/NavigationGuard';
import { CapitalMarketsLayout } from './components/layout/CapitalMarketsLayout';
import { AuthLoading } from './pages/auth/AuthShell';
import { importWithChunkReloadOnce } from './lib/chunkLoadRetry';
import { postAuthPath } from './lib/capitalOnboarding';
import { isAdmin } from './lib/adminTools';

const WelcomePage = lazy(() => importWithChunkReloadOnce(() => import('./pages/WelcomePage')));

const LoginPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/LoginPage')));
const ForgotPasswordPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/ForgotPasswordPage')));
const ResetPasswordPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/ResetPasswordPage')));
const AuthConfirmPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/AuthConfirmPage')));
const NotFoundPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/NotFoundPage')));
const OAuthCallback = lazy(() => importWithChunkReloadOnce(() => import('./pages/OAuthCallback')));
const OnboardingPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/onboarding/OnboardingPage')));
const NewMember = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/NewMember')));
const CapitalDealsAdmin = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/CapitalDealsAdmin')));
const FundRadarAdmin = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/FundRadarAdmin')));
const ApplicationsAdmin = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/ApplicationsAdmin')));
const VentureTerminal = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/VentureTerminal')));
const AtlasAdmin = lazy(() => importWithChunkReloadOnce(() => import('./pages/admin/AtlasAdmin')));
const CapitalMarketsDashboardPage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/DashboardPage'))
);
const CapitalMarketsDealsPage = lazy(() => importWithChunkReloadOnce(() => import('./pages/capital-markets/DealsPage')));
const CapitalMarketsDealDetailPage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/DealDetailPage'))
);
const CapitalMarketsEventsPage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/CapitalMarketsEventsPage'))
);
const CapitalMarketsPartnersPage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/PartnersPage'))
);
const GettingStartedPage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/GettingStartedPage'))
);
const CapitalProfilePage = lazy(() =>
  importWithChunkReloadOnce(() => import('./pages/capital-markets/CapitalProfilePage'))
);

/**
 * Retired full-page routes (components removed from repo; `<Navigate>` aliases remain below):
 * - `/calendar` → `/events`
 * - `/perks`, `/perks/:id` → `/partners` (Member Benefits)
 * - `/travel`, `/concierge`, `/conversation` → `/dashboard`
 * - `/tasks`, `/home`, `/memberships`, `/experiences`, `/explore`, `/membership` → `/dashboard`
 * - `/admin` (no trailing path) → `/dashboard`
 * - Legacy marketing shell (`HomePage`, `MembershipsPage`, `ExperiencesPage`) removed; capital markets routes are canonical.
 */

// Protected route component - redirects to onboarding if not completed
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth();
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin/');

  // Always wait for auth to finish loading before making routing decisions
  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Skip onboarding redirect for admin routes so admins can reach /admin/members/new
  if (!isAdminRoute && (user.onboarding_completed === false || user.onboarding_completed === undefined)) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
};

// Admin route - signed-in members whose members.role is 'admin'; everyone else goes to /dashboard.
// The pages and Supabase RLS check the role again, so this is not the only gate.
const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <AuthLoading />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdmin(user)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};

// Onboarding route - only accessible if onboarding is not completed
const OnboardingRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth();
  
  if (isLoading) {
    return <AuthLoading />;
  }
  
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  // If onboarding is completed (explicitly true), land on capital markets shell (not legacy `/` home)
  if (user.onboarding_completed === true) {
    return <Navigate to="/dashboard" replace />;
  }
  
  return <>{children}</>;
};


// Public route component - redirects to home if already authenticated
const PublicRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth();

  // Always wait for auth to finish loading before making routing decisions
  if (isLoading) {
    return <AuthLoading />;
  }

  // Only redirect if we're sure user is authenticated (after loading is complete)
  if (user) {
    return <Navigate to={postAuthPath(user)} replace />;
  }

  return <>{children}</>;
};

const CapitalMarketsRoute = () => {
  return (
    <ProtectedRoute>
      <CapitalMarketsLayout />
    </ProtectedRoute>
  );
};

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PostHogIdentify />
        <IntercomProvider>
          <ThemeProvider>
            <Router>
              <ScrollToTop />
              <NavigationGuard />
              <ErrorBoundary>
                <Suspense fallback={<AuthLoading />}>
                  <Routes>
            {/* Public routes with redirect if authenticated */}
            <Route
              path="/login"
              element={
                <PublicRoute>
                  <LoginPage />
                </PublicRoute>
              }
            />
            <Route
              path="/forgot-password"
              element={
                <PublicRoute>
                  <ForgotPasswordPage />
                </PublicRoute>
              }
            />
            {/* Recovery links from email; must not use PublicRoute (would bounce authed session to /) */}
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            {/* Email links land here. Must not use PublicRoute, and must not verify on load. */}
            <Route path="/auth/confirm" element={<AuthConfirmPage />} />
            <Route path="/auth/callback" element={<Navigate to="/dashboard" replace />} />
            <Route path="/welcome" element={<WelcomePage />} />
            
            {/* OAuth Callback Route (public - handles OAuth redirects) */}
            <Route path="/oauth-callback" element={<OAuthCallback />} />

            {/* Onboarding Route */}
            <Route
              path="/onboarding"
              element={
                <OnboardingRoute>
                  <OnboardingPage />
                </OnboardingRoute>
              }
            />

            {/* Capital Markets Routes. The shell stays mounted so page changes don't flash the sidebar. */}
            <Route element={<CapitalMarketsRoute />}>
              <Route path="/dashboard" element={<CapitalMarketsDashboardPage />} />
              <Route path="/deals" element={<CapitalMarketsDealsPage />} />
              <Route path="/deals/:id" element={<CapitalMarketsDealDetailPage />} />
              <Route path="/events" element={<CapitalMarketsEventsPage />} />
              <Route path="/partners" element={<CapitalMarketsPartnersPage />} />
              <Route path="/getting-started" element={<GettingStartedPage />} />
              {/* One route for every profile tab, so switching tabs never remounts the page. */}
              <Route path="/profile/:section?" element={<CapitalProfilePage />} />
            </Route>
            <Route path="/concierge" element={<Navigate to="/dashboard" replace />} />
            <Route path="/members" element={<Navigate to="/dashboard" replace />} />

            {/* Default: capital markets dashboard */}
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Navigate to="/dashboard" replace />
                </ProtectedRoute>
              }
            />
            <Route path="/home" element={<Navigate to="/dashboard" replace />} />
            <Route
              path="/calendar"
              element={
                <ProtectedRoute>
                  <Navigate to="/events" replace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/perks"
              element={
                <ProtectedRoute>
                  <Navigate to="/partners" replace />
                </ProtectedRoute>
              }
            />
            <Route path="/memberships" element={<Navigate to="/dashboard" replace />} />
            <Route path="/experiences" element={<Navigate to="/dashboard" replace />} />
            <Route path="/preferences/all" element={<Navigate to="/profile/personal" replace />} />
            <Route path="/conversation/:taskId?" element={<Navigate to="/dashboard" replace />} />

            {/* Admin tools: AdminRoute checks members.role; each page also checks it. List them in src/lib/adminTools.ts. */}
            <Route
              path="/admin/members/new"
              element={
                <AdminRoute>
                  <NewMember />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/deals"
              element={
                <AdminRoute>
                  <CapitalDealsAdmin />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/fund-radar"
              element={
                <AdminRoute>
                  <FundRadarAdmin />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/applications"
              element={
                <AdminRoute>
                  <ApplicationsAdmin />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/venture"
              element={
                <AdminRoute>
                  <VentureTerminal />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/atlas"
              element={
                <AdminRoute>
                  <AtlasAdmin />
                </AdminRoute>
              }
            />

            {/* Legacy/Redirect routes */}
            <Route path="/travel" element={<Navigate to="/dashboard" replace />} />
            <Route path="/tasks" element={<Navigate to="/dashboard" replace />} />
            <Route path="/admin" element={<Navigate to="/dashboard" replace />} />
            <Route path="/perks/:id" element={<Navigate to="/partners" replace />} />
            <Route path="/explore" element={<Navigate to="/dashboard" replace />} />
            <Route path="/explore/:id" element={<Navigate to="/dashboard" replace />} />
            <Route path="/membership" element={<Navigate to="/dashboard" replace />} />

            {/* Catch all route */}
            <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </Router>
        </ThemeProvider>
        </IntercomProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;