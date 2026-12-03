import { ArrowRight } from 'lucide-react';
import { cn } from '../lib/cn';
import {
  MODULE_SCREENS,
  MODULE_TABS,
  type LandingModuleKey,
} from './content';
import type { LandingActions } from './types';

export function ShowcaseSection({
  actions,
  selected,
  onSelect,
}: {
  actions: LandingActions;
  selected: LandingModuleKey;
  onSelect: (key: LandingModuleKey) => void;
}) {
  const screen = MODULE_SCREENS[selected];

  return (
    <section
      id="experience"
      className="scroll-mt-24 border-y border-neutral-border bg-white py-24 lg:py-32"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="reveal-section max-w-3xl space-y-4">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-navy-deep">
            Interactive Product Experience
          </span>
          <h2 className="font-display text-3xl font-extrabold leading-tight text-navy-midnight sm:text-4xl lg:text-[2.85rem]">
            Workforce Intelligence, Made Actionable.
          </h2>
          <p className="text-base leading-relaxed text-neutral-muted sm:text-lg">
            Select any of the eight connected KARYASETU modules below to inspect how
            workforce profiles, capability diagnostics, and rule-based internal
            mobility operate together.
          </p>
        </div>

        <div
          className="reveal-section mt-10 flex flex-wrap gap-2.5"
          role="tablist"
          aria-label="KARYASETU application modules"
        >
          {MODULE_TABS.map((tab) => {
            const isActive = tab.key === selected;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="showcase-viewport"
                id={`showcase-tab-${tab.key}`}
                onClick={() => onSelect(tab.key)}
                className={cn(
                  'rounded-lg px-4 py-2 text-xs font-semibold transition-colors sm:text-sm',
                  isActive
                    ? 'bg-navy-midnight font-bold text-electric-yellow'
                    : 'border border-neutral-border bg-white text-navy-deep hover:bg-neutral-light'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="showcase-stage reveal-section mt-8">
          <div className="showcase-window rounded-2xl border border-navy-deep bg-navy-midnight p-2.5 shadow-architectural-lg sm:p-3.5">
            <div className="flex items-center justify-between border-b border-navy-deep/80 px-4 py-2.5 text-xs text-neutral-light/80">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-electric-yellow" />
                <span className="h-2.5 w-2.5 rounded-full bg-navy-slate" />
                <span className="h-2.5 w-2.5 rounded-full bg-navy-slate" />
                <span className="ml-2 font-mono text-[11px] text-neutral-light/70">
                  KARYASETU Enterprise Environment · Interactive Module View
                </span>
              </div>
              <span className="hidden text-[11px] font-semibold text-electric-gold sm:inline-block">
                Deterministic &amp; Auditable Architecture
              </span>
            </div>

            <div
              id="showcase-viewport"
              role="tabpanel"
              aria-labelledby={`showcase-tab-${selected}`}
              className="mt-2 min-h-[260px] rounded-xl border border-neutral-border bg-white p-6 sm:p-8"
            >
              <div key={selected} className="screen-animate">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-neutral-light pb-4">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-electric-yellow">
                      {screen.badge}
                    </span>
                    <h3 className="mt-1 font-display text-xl font-bold text-navy-midnight sm:text-2xl">
                      {screen.title}
                    </h3>
                    <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-muted sm:text-sm">
                      {screen.subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={actions.onEnterApp}
                    className="inline-flex items-center gap-2 rounded-lg bg-navy-midnight px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-navy-deep"
                  >
                    Open workspace
                    <ArrowRight size={13} className="text-electric-yellow" aria-hidden="true" />
                  </button>
                </div>

                {screen.body}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
