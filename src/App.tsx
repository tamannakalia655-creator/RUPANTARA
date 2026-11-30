import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Navbar } from './components/Navbar';
import { AboutPage } from './pages/AboutPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AIInnovationLabPage } from './pages/AIInnovationLabPage';
import { ArtisanDashboardPage } from './pages/ArtisanDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { BuyerDashboardPage } from './pages/BuyerDashboardPage';
import { CartCheckoutPage } from './pages/CartCheckoutPage';
import { CraftDetailPage } from './pages/CraftDetailPage';
import { ExploreHeritagePage } from './pages/ExploreHeritagePage';
import { HelpCentrePage } from './pages/HelpCentrePage';
import { HomePage } from './pages/HomePage';
import { MarketplacePage } from './pages/MarketplacePage';
import { PassportVerifyPage } from './pages/PassportVerifyPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { SaathiPage } from './pages/SaathiPage';
import { StudentCollectionPage } from './pages/StudentCollectionPage';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { SaathiFloatingWidget } from './components/saathi/SaathiFloatingWidget';
import { SplashScreen } from './components/SplashScreen';
import type { UserRole } from './types';

function ScrollToTop() {
  const { pathname } = useLocation();
  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, authReady } = useApp();
  if (!authReady) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="bg-[#FFFFFF] border border-[#1B3B2F]/14 px-8 py-6 text-center space-y-2 shadow-sm">
          <div className="w-6 h-6 mx-auto border-2 border-[#1B3B2F] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-medium text-[#1C2420]">Restoring your account session...</p>
        </div>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    const fallback =
      user.role === 'ADMIN'
        ? '/dashboard/admin'
        : user.role === 'ARTISAN'
          ? '/dashboard/artisan'
          : user.role === 'STUDENT'
            ? '/dashboard/student'
            : '/dashboard/buyer';
    return <Navigate to={fallback} replace />;
  }
  return <>{children}</>;
}

function AppRoutes() {
  const { pathname } = useLocation();
  const isDedicatedPortal =
    pathname.startsWith('/dashboard/artisan') || pathname.startsWith('/dashboard/admin');

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F4] text-[#1C2420]">
      <SplashScreen />
      <ScrollToTop />
      {!isDedicatedPortal && <Navbar />}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/heritage" element={<ExploreHeritagePage />} />
          <Route path="/heritage/:craftId" element={<CraftDetailPage />} />
          <Route path="/student-collection" element={<StudentCollectionPage />} />
          <Route path="/marketplace" element={<MarketplacePage />} />
          <Route path="/product/:productId" element={<ProductDetailPage />} />
          <Route path="/customize" element={<AIInnovationLabPage defaultModule="kalamorph" />} />
          <Route path="/craftloop" element={<AIInnovationLabPage defaultModule="craftloop" />} />
          <Route path="/ai-lab" element={<AIInnovationLabPage defaultModule="kalamorph" />} />
          <Route path="/saathi" element={<SaathiPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/help" element={<HelpCentrePage />} />
          <Route path="/passport/:passportId" element={<PassportVerifyPage />} />
          <Route path="/cart" element={<CartCheckoutPage />} />
          <Route path="/login" element={<AuthPage />} />
          <Route
            path="/dashboard/buyer"
            element={
              <ProtectedRoute allowedRoles={['BUYER']}>
                <BuyerDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/student"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <StudentDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/artisan"
            element={
              <ProtectedRoute allowedRoles={['ARTISAN']}>
                <ArtisanDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {!isDedicatedPortal && <Footer />}
      <SaathiFloatingWidget />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
