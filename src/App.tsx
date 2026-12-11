import React, { useState, useEffect } from 'react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { NexusProvider, useNexus } from './context/NexusContext';
import { PublicPortfolio } from './components/portfolio/PublicPortfolio';
import { AuthPortalGate } from './components/auth/AuthPortalGate';
import { PrivatePortal } from './components/portal/PrivatePortal';
import { bootstrapGoogleAnalytics, trackEvent, trackPageView } from './lib/analytics';
import { buildVirtualPagePath } from './utils/analyticsLogic';

function isPortalHash(hash: string): boolean {
  const clean = hash.replace(/^#\/?/, '').toLowerCase();
  return clean === 'portal';
}

function NexusRouter() {
  const { authReady, user, isAuthorized } = useNexus();
  const [gaReady, setGaReady] = useState(false);
  const [view, setView] = useState<'portfolio' | 'portal'>(() => {
    if (typeof window !== 'undefined' && isPortalHash(window.location.hash)) {
      return 'portal';
    }
    return 'portfolio';
  });

  useEffect(() => {
    let active = true;
    bootstrapGoogleAnalytics().then((id) => {
      if (active && id) setGaReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onHash = () => {
      if (isPortalHash(window.location.hash)) {
        setView('portal');
      } else if (gaReady) {
        trackPageView(buildVirtualPagePath('portfolio', window.location.hash));
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [gaReady]);

  useEffect(() => {
    if (!gaReady) return;
    if (view === 'portfolio') {
      trackPageView(buildVirtualPagePath('portfolio', window.location.hash));
    } else if (authReady && (!user || !isAuthorized)) {
      trackPageView(buildVirtualPagePath('portal_login'), 'SAYAN NEXUS — Portal Login');
    }
  }, [gaReady, view, authReady, user, isAuthorized]);

  const openPortal = () => {
    setView('portal');
    window.history.replaceState(null, '', '#portal');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    trackEvent('portal_open');
  };

  const backToPortfolio = () => {
    setView('portfolio');
    window.history.replaceState(null, '', '#home');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  if (view === 'portfolio') {
    return <PublicPortfolio onOpenPortal={openPortal} />;
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#060B18] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-[#0071E3] border-t-transparent animate-spin mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Verifying SAYAN NEXUS session...
          </p>
        </div>
      </div>
    );
  }

  if (!user || !isAuthorized) {
    return <AuthPortalGate onBackToPortfolio={backToPortfolio} />;
  }

  return <PrivatePortal onBackToPortfolio={backToPortfolio} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <NexusProvider>
        <NexusRouter />
      </NexusProvider>
    </ErrorBoundary>
  );
}
