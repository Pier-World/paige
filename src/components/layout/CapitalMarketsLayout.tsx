import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { CapitalMarketsSidebar } from './CapitalMarketsSidebar';
import { OrientationWidget } from '../capital-markets/OrientationWidget';
import { PageTransition } from '../motion/PageTransition';
import { LoadingState } from '../../pages/capital-markets/PageStates';
import { Suspense } from 'react';

function warmCapitalRoutes() {
  void import('../../pages/capital-markets/DashboardPage');
  void import('../../pages/capital-markets/DealsPage');
  void import('../../pages/capital-markets/DealDetailPage');
  void import('../../pages/capital-markets/CapitalMarketsEventsPage');
  void import('../../pages/capital-markets/PartnersPage');
  void import('../../pages/capital-markets/CapitalProfilePage');
}

export function CapitalMarketsLayout() {
  const location = useLocation();
  const [suppressEnter, setSuppressEnter] = useState(
    () => (location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding === true
  );

  useEffect(() => {
    const idleId = window.requestIdleCallback?.(warmCapitalRoutes);
    const timerId = idleId === undefined ? window.setTimeout(warmCapitalRoutes, 250) : undefined;
    return () => {
      if (idleId !== undefined) window.cancelIdleCallback?.(idleId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
  }, []);

  useEffect(() => {
    if ((location.state as { fromOnboarding?: boolean } | null)?.fromOnboarding) {
      setSuppressEnter(true);
      return;
    }
    if (suppressEnter && location.pathname !== '/dashboard') {
      setSuppressEnter(false);
    }
  }, [location.pathname, location.state, suppressEnter]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <CapitalMarketsSidebar />
      <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto pt-14 lg:pt-0">
        {/* Mobile: the same progress widget as the desktop side nav, pinned above page content. */}
        <OrientationWidget variant="banner" className="mx-6 mt-5 sm:mx-10 lg:hidden" />
        <Suspense
          fallback={
            <div className="page-frame">
              <div className="mb-10 space-y-3">
                <div className="skeleton-shimmer h-3 w-20 rounded-md" />
                <div className="skeleton-shimmer h-8 w-64 max-w-full rounded-md" />
                <div className="gilt-rule mt-6 w-12" />
              </div>
              <LoadingState label="Loading page" />
            </div>
          }
        >
          <PageTransition suppressEnter={suppressEnter}>
            <Outlet />
          </PageTransition>
        </Suspense>
      </main>
    </div>
  );
}
