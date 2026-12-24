import React from 'react';
import { cn } from '@/lib/utils';
import { Sidebar } from '@/components/layout/sidebar';
import { Header } from '@/components/layout/header';
import { PageTour } from '@/components/onboarding/page-tour';
import { OnboardingGate } from '@/components/onboarding/onboarding-gate';
import { readTourMode, setTourMode, type TourMode } from '@/lib/onboarding';
import { getPageTourProfile } from '@/lib/page-tours';
import { SkinBackdrop } from '@/components/skin/skin-backdrop';
import { SkinSweep } from '@/components/skin/skin-sweep';
import { revealPage } from '@/skin/sweep';
import { markScrolled } from '@/skin/scrolled';
import { useActiveSkin } from '@/skin/active';
import { zustandAppStore } from '@/store/app-store';
import { TourDataContext } from '@/components/onboarding/tour-data';

interface LayoutProps {
  children: React.ReactNode;
  currentPath: string;
  onNavigate: (path: string) => void;
  wsConnected?: boolean;
  searchTarget?: string;
}

export const Layout: React.FC<LayoutProps> = ({
  children,
  currentPath,
  onNavigate,
  wsConnected = false,
  searchTarget,
}) => {
  const { sidebarCollapsed } = zustandAppStore();
  const backdrop = useActiveSkin((state) => !!state.skin?.effects?.page);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [tourReplayToken, setTourReplayToken] = React.useState(0);
  // Held here rather than read inside the tour so that answering the welcome
  // question starts the current page's tour immediately.
  const [tourMode, setTourModeState] = React.useState<TourMode | null>(() => readTourMode());
  const tourAvailable = Boolean(getPageTourProfile(currentPath));
  const [samplePath, setSamplePath] = React.useState<string | null>(null);
  const showingSamples = samplePath === currentPath;
  const shellRef = React.useRef<HTMLDivElement>(null);
  const previousScrollRef = React.useRef(0);
  const onTourOpenChange = React.useCallback((path: string | null) => {
    // Capture before the sample projection changes the page's scroll height.
    if (path) previousScrollRef.current = shellRef.current?.querySelector('main')?.scrollTop ?? 0;
    setSamplePath(path);
  }, []);

  React.useLayoutEffect(() => {
    const shell = shellRef.current;
    if (!shell || !showingSamples) return;
    const main = shell.querySelector('main');
    // Pointer and keyboard actions must not save sample values to the server.
    shell.inert = true;
    return () => {
      shell.inert = false;
      if (main) main.scrollTop = previousScrollRef.current;
    };
  }, [showingSamples]);

  // 新页面已经就位，过场可以扫出。
  React.useEffect(revealPage, [currentPath]);

  const chooseTourMode = React.useCallback((mode: TourMode) => {
    setTourMode(mode);
    setTourModeState(mode);
  }, []);

  React.useEffect(() => {
    if (!searchTarget) return;
    let attempts = 0;
    let retryTimer: number | undefined;
    let highlightTimer: number | undefined;

    const locate = () => {
      const target = Array.from(document.querySelectorAll<HTMLElement>('[data-setting-anchor]'))
        .find((element) => element.dataset.settingAnchor === searchTarget);
      if (!target) {
        if (attempts++ < 30) retryTimer = window.setTimeout(locate, 100);
        return;
      }
      if (!target.getClientRects().length) {
        window.dispatchEvent(new CustomEvent('settings:reveal', { detail: target }));
        if (attempts++ < 30) retryTimer = window.setTimeout(locate, 50);
        return;
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.remove('settings-search-highlight');
      void target.offsetWidth;
      target.classList.add('settings-search-highlight');
      highlightTimer = window.setTimeout(() => target.classList.remove('settings-search-highlight'), 2600);
    };

    retryTimer = window.setTimeout(locate, 40);
    return () => {
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      if (highlightTimer !== undefined) window.clearTimeout(highlightTimer);
    };
  }, [currentPath, searchTarget]);

  return (
    <TourDataContext.Provider value={showingSamples}>
    <div ref={shellRef} className="v2-shell flex h-dvh overflow-hidden bg-background" data-tour-sample={showingSamples || undefined}>
      <Sidebar currentPath={currentPath} onNavigate={onNavigate} mobileMenuOpen={mobileMenuOpen} onMobileMenuChange={setMobileMenuOpen} />
      <div data-skin-stage className="v2-stage flex flex-1 flex-col overflow-hidden">
        <Header
          currentPath={currentPath}
          mobileMenuOpen={mobileMenuOpen}
          onMobileMenuChange={setMobileMenuOpen}
          wsConnected={wsConnected}
          onNavigate={onNavigate}
          tourAvailable={tourAvailable}
          onReplayTour={() => setTourReplayToken((token) => token + 1)}
        />
        <div className={cn('flex min-h-0 flex-1 flex-col', backdrop && 'relative isolate')}>
        {backdrop && <SkinBackdrop part="page" />}
        <main
          data-tour="page-content"
          data-skin="page"
          onScroll={markScrolled}
          className={cn(
            'v2-main flex-1 overflow-y-auto overflow-x-hidden p-4 pt-[calc(1rem+var(--topbar-under))] sm:p-6 sm:pt-[calc(1.5rem+var(--topbar-under))] xl:p-9 xl:pt-[calc(2.25rem+var(--topbar-under))]',
            currentPath === '/' && 'xl:py-6 xl:pt-[calc(1.5rem+var(--topbar-under))]',
            sidebarCollapsed ? 'lg:ml-0' : 'ml-0'
          )}
        >
          {/* Chat pages need a definite height through the width wrapper.
              Keep short viewports scrollable so controls cannot crowd out chat. */}
          <div className={cn('v2-workspace [&>*]:max-w-none', currentPath === '/' && 'lg:min-h-full lg:flex lg:flex-col', currentPath === '/playground' && 'h-full min-h-[32rem]')}>
            {children}
          </div>
        </main>
        </div>
        <SkinSweep />
      </div>
      <OnboardingGate mode={tourMode} onChoose={chooseTourMode} />
      <PageTour
        currentPath={currentPath}
        replayToken={tourReplayToken}
        tourMode={tourMode}
        onCloseAllTours={() => chooseTourMode('veteran')}
        onOpenChange={onTourOpenChange}
      />
    </div>
    </TourDataContext.Provider>
  );
};

export default Layout;
