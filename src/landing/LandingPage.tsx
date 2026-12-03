import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LandingHero } from './LandingHero';
import { LandingNav } from './LandingNav';
import { LandingFooter } from './LandingFooter';
import { LandingModals } from './LandingModals';
import { ShowcaseSection } from './ShowcaseSection';
import { StorySection } from './StorySection';
import {
  BenefitsSection,
  CapabilitiesSection,
  FinalCtaSection,
  IntroSection,
} from './LandingSections';
import { type LandingModuleKey } from './content';
import { useArchitectureScene } from './useArchitectureScene';
import { useLandingMotion } from './useLandingMotion';
import type { LandingActions, LandingModal } from './types';
import { SessionGate } from '../lib/routeGuard';
import './landing.css';

const HEADER_OFFSET = 88;

export function LandingPage({
  authenticated,
  session,
  onEnterApp,
}: {
  authenticated: boolean;
  session: SessionGate;
  onEnterApp: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollFrame = useRef(0);
  const [selectedModule, setSelectedModule] = useState<LandingModuleKey>('overview');
  const [modal, setModal] = useState<LandingModal>(null);

  useEffect(() => {
    return () => window.cancelAnimationFrame(scrollFrame.current);
  }, []);

  // An explicit animation keeps in-page navigation working even where native
  // smooth scrolling is unavailable (embedded browsers, some automation hosts).
  const animateScroll = useCallback((destination: number) => {
    window.cancelAnimationFrame(scrollFrame.current);
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = window.scrollY;
    const distance = destination - start;

    // CSS `scroll-behavior: smooth` would otherwise restart a native animation
    // on every frame, so the manual tween overrides it while it runs.
    const html = document.documentElement;
    const previousBehavior = html.style.scrollBehavior;
    const jump = (value: number) => {
      html.style.scrollBehavior = 'auto';
      window.scrollTo(0, value);
      html.style.scrollBehavior = previousBehavior;
    };

    if (reduceMotion || Math.abs(distance) < 2) {
      jump(destination);
      return;
    }

    const duration = Math.min(900, Math.max(320, Math.abs(distance) * 0.28));
    let startedAt = 0;
    const step = (now: number) => {
      if (!startedAt) startedAt = now;
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      jump(start + distance * eased);
      if (progress < 1) {
        scrollFrame.current = window.requestAnimationFrame(step);
      }
    };
    scrollFrame.current = window.requestAnimationFrame(step);
  }, []);

  const scrollTo = useCallback(
    (id: string) => {
      if (id === 'top') {
        animateScroll(0);
        return;
      }
      const target = document.getElementById(id);
      if (!target) return;
      const top =
        target.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET;
      animateScroll(Math.max(0, top));
    },
    [animateScroll]
  );

  const actions = useMemo<LandingActions>(
    () => ({
      authenticated,
      session,
      onEnterApp,
      onScrollTo: scrollTo,
      onOpenDemo: () => setModal('demo'),
      onOpenContact: () => setModal('contact'),
      onJumpToShowcase: (key) => {
        setSelectedModule(key);
        window.requestAnimationFrame(() => scrollTo('experience'));
      },
    }),
    [authenticated, session, onEnterApp, scrollTo]
  );

  useArchitectureScene(rootRef);
  useLandingMotion(rootRef);

  return (
    <div ref={rootRef} className="landing-root min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-navy-midnight focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <LandingNav actions={actions} />

      <main id="main-content">
        <LandingHero actions={actions} />
        <IntroSection />
        <CapabilitiesSection actions={actions} />
        <ShowcaseSection
          actions={actions}
          selected={selectedModule}
          onSelect={setSelectedModule}
        />
        <StorySection />
        <BenefitsSection actions={actions} />
        <FinalCtaSection actions={actions} />
      </main>

      <LandingFooter actions={actions} />
      <LandingModals modal={modal} onClose={() => setModal(null)} actions={actions} />
    </div>
  );
}
