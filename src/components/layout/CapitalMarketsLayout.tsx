import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { CapitalMarketsSidebar } from './CapitalMarketsSidebar';
import { PageTransition } from '../motion/PageTransition';
import { LoadingState } from '../../pages/capital-markets/PageStates';
import { Suspense, type CSSProperties } from 'react';
import { FeedbackLauncher } from '../capital-markets/FeedbackDialog';
import { Toaster } from '../ui/Toaster';
import { ACTIVE_SITE_BANNER, isBannerLive } from '../../lib/siteBanner';
import { SITE_BANNER_HEIGHT, SiteBanner, useBannerClock } from './SiteBanner';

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

  const now = useBannerClock(ACTIVE_SITE_BANNER);
  const banner = isBannerLive(ACTIVE_SITE_BANNER, now) ? ACTIVE_SITE_BANNER : null;
  // Fixed elements (the mobile top bar) read this to sit below the banner.
  const bannerOffset = { '--site-banner-h': `${banner ? SITE_BANNER_HEIGHT : 0}px` } as CSSProperties;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background" style={bannerOffset}>
      {banner ? <SiteBanner config={banner} now={now} /> : null}
      <div className="flex min-h-0 flex-1">
        <CapitalMarketsSidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto pt-14 lg:pt-0">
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
      <FeedbackLauncher />
      <Toaster />
    </div>
  );
}
