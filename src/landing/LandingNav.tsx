import { useEffect, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { BrandMark } from '../components/layout/Brand';
import type { LandingActions } from './types';

const NAV_ITEMS = [
  { id: 'platform', label: 'Platform' },
  { id: 'experience', label: 'Solutions' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'about', label: 'About' },
];

// Backwards-compatible alias so any other references keep working.
export function LandingMark({ size = 36 }: { size?: number }) {
  return <BrandMark size={size} />;
}

export function LandingNav({ actions }: { actions: LandingActions & { session: string } }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>('top');
  const { authenticated, session } = actions;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (section): section is HTMLElement => Boolean(section)
    );
    if (sections.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 }
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const goToSection = (id: string) => {
    setOpen(false);
    actions.onScrollTo(id);
  };

  return (
    <header
      className={cn('consulting-nav fixed inset-x-0 top-0 z-40', scrolled && 'is-scrolled')}
    >
      <div className="h-[2px] w-full overflow-hidden bg-transparent">
        <div
          id="globalScrollProgress"
          className="h-full origin-left scale-x-0 bg-electric-yellow"
        />
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-20 items-center justify-between">
          <button
            type="button"
            onClick={() => actions.onScrollTo('top')}
            className="group inline-flex items-center gap-3 text-left"
            aria-label="KARYASETU home"
          >
            <span className="transition-transform duration-300 group-hover:scale-105">
              <LandingMark />
            </span>
            <span>
              <span className="block font-display text-lg font-extrabold leading-none tracking-[0.15em] text-navy-midnight">
                KARYASETU
              </span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-neutral-muted">
                Workforce Intelligence
              </span>
            </span>
          </button>

          <nav className="hidden items-center gap-9 text-sm font-medium text-navy-deep lg:flex">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToSection(item.id)}
                className={cn(
                  'nav-link relative py-1 transition-colors hover:text-navy-midnight',
                  "after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-0 after:bg-electric-yellow after:transition-all after:content-[''] hover:after:w-full",
                  active === item.id && 'is-active'
                )}
                aria-current={active === item.id ? 'true' : undefined}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-4"><button
              type="button"
              onClick={actions.onEnterApp}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-navy-deep transition-colors hover:text-navy-midnight sm:inline-flex"
            >
              {session === 'authenticated' ? 'Open Workspace' : 'Sign In'}</button>
            <button
              type="button"
              onClick={actions.onEnterApp}
              className="inline-flex items-center justify-center rounded-lg bg-electric-yellow px-4 py-2.5 text-sm font-bold text-navy-midnight shadow-yellow-cta transition-all duration-200 hover:-translate-y-0.5 hover:bg-electric-gold sm:px-5"
            >
              {session === 'authenticated' ? 'Dashboard' : 'Get Started'}
            </button>
            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-lg border border-neutral-border bg-white text-navy-midnight lg:hidden"
              onClick={() => setOpen((current) => !current)}
              aria-expanded={open}
              aria-label={open ? 'Close menu' : 'Open menu'}
            >
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </div>

      {open ? (
        <div className="border-t border-neutral-border bg-white px-4 pb-5 pt-3 sm:px-6 lg:hidden">
          <nav className="flex flex-col" aria-label="Mobile navigation">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => goToSection(item.id)}
                className="flex items-center justify-between border-b border-neutral-light py-3 text-sm font-semibold text-navy-deep"
              >
                {item.label}
                <ArrowRight size={14} className="text-neutral-muted" />
              </button>
            ))}
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  actions.onEnterApp();
                }}
                className="rounded-lg bg-navy-midnight px-4 py-3 text-sm font-semibold text-white"
              >
                {session === 'authenticated' ? 'Open Workspace' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  actions.onEnterApp();
                }}
                className="rounded-lg bg-electric-yellow px-4 py-3 text-sm font-bold text-navy-midnight"
              >
                {session === 'authenticated' ? 'Go to Dashboard' : 'Get Started'}
              </button>
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
