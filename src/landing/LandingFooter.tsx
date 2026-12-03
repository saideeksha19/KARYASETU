import { BrandMark } from '../components/layout/Brand';
import type { LandingActions } from './types';

const FOOTER_LINKS = [
  { id: 'platform', label: 'Platform' },
  { id: 'experience', label: 'Solutions' },
  { id: 'how-it-works', label: 'How It Works' },
  { id: 'about', label: 'About' },
];

export function LandingFooter({ actions }: { actions: LandingActions }) {
  return (
    <footer className="reveal-section border-t border-neutral-border bg-white pb-12 pt-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-8 border-b border-neutral-border pb-10 md:flex-row md:items-center">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => actions.onScrollTo('top')}
              className="inline-flex items-center gap-3"
              aria-label="Back to top"
            >
              <BrandMark size={28} />
              <span className="font-display text-lg font-extrabold tracking-[0.14em] text-navy-midnight">
                KARYASETU
              </span>
            </button>
            <p className="text-sm text-neutral-muted">
              Connecting people, skills and opportunities.
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-8 gap-y-3 text-sm font-medium text-navy-deep"
          >
            {FOOTER_LINKS.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => actions.onScrollTo(link.id)}
                className="transition-colors hover:text-navy-midnight"
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={actions.onOpenContact}
              className="transition-colors hover:text-navy-midnight"
            >
              Contact
            </button>
            <button
              type="button"
              onClick={actions.onEnterApp}
              className="font-semibold text-navy-midnight transition-colors hover:text-navy-deep"
            >
              {actions.authenticated ? 'Dashboard' : 'Sign In'}
            </button>
          </nav>
        </div>

        <div className="flex flex-col items-start justify-between gap-4 pt-7 text-xs text-neutral-muted sm:flex-row sm:items-center">
          <p>
            © {new Date().getFullYear()} KARYASETU. Workforce Intelligence &amp;
            Talent Growth Platform. All rights reserved.
          </p>
          <p className="font-medium text-navy-deep">
            One connected platform · Eight integrated capabilities
          </p>
        </div>
      </div>
    </footer>
  );
}
