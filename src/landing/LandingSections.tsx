import type { ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { Counter } from './Counter';
import type { LandingModuleKey } from './content';
import type { LandingActions } from './types';

/* -------------------------------------------------------------------------- */
/* Introduction                                                               */
/* -------------------------------------------------------------------------- */

export function IntroSection() {
  return (
    <section
      id="intro-section"
      className="relative overflow-hidden border-y border-neutral-border bg-white py-24 lg:py-32"
    >
      <div
        data-parallax-speed="0.1"
        className="parallax-layer pointer-events-none absolute right-0 top-12 h-96 w-96 rounded-full bg-neutral-light/60 blur-3xl"
      />
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="reveal-section grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="space-y-6 lg:col-span-6">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-navy-deep">
              Strategic Foundation
            </span>
            <h2 className="font-display text-3xl font-extrabold leading-[1.12] text-navy-midnight sm:text-4xl lg:text-[2.85rem]">
              People Are Your Greatest Potential.
            </h2>
            <p className="text-base leading-relaxed text-neutral-muted sm:text-lg">
              Understanding people, recognizing skills and creating opportunities
              for growth are essential to building a stronger workforce.
              KARYASETU brings these capabilities into one connected platform.
            </p>
            <div className="grid grid-cols-2 gap-6 border-t border-neutral-border pt-2">
              <div>
                <span className="block font-display text-2xl font-extrabold text-navy-midnight">
                  Unified Context
                </span>
                <span className="mt-1 block text-xs text-neutral-muted sm:text-sm">
                  Skills, workload check-ins, and growth plans linked to each
                  employee profile.
                </span>
              </div>
              <div>
                <span className="block font-display text-2xl font-extrabold text-navy-midnight">
                  Rule-Based Clarity
                </span>
                <span className="mt-1 block text-xs text-neutral-muted sm:text-sm">
                  Transparent suitability matching and verifiable audit records
                  across every workflow.
                </span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-neutral-border bg-neutral-ivory p-6 shadow-consulting-card sm:p-8">
              <div className="flex items-center justify-between border-b border-neutral-border pb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-navy-deep">
                  KARYASETU Workforce Architecture
                </span>
                <span className="rounded bg-electric-gold/60 px-2.5 py-1 text-[11px] font-bold text-navy-midnight">
                  Connected System
                </span>
              </div>

              <div className="mt-6 space-y-4">
                <div className="depth-hover-card flex items-start gap-4 rounded-xl border border-neutral-border bg-white p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-midnight font-display text-sm font-bold text-electric-yellow">
                    01
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-navy-midnight">
                      People &amp; Organizational Context
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-muted">
                      Structured employee profiles, departmental topology, and
                      regular workload check-ins establish operational clarity.
                    </p>
                  </div>
                </div>

                <div className="depth-hover-card flex items-start gap-4 rounded-xl border border-neutral-border bg-white p-4">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-deep font-display text-sm font-bold text-electric-gold">
                    02
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-navy-midnight">
                      Capabilities &amp; Structured Growth
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-muted">
                      Skills intelligence highlights current strengths and
                      capability gaps, guiding targeted development plans.
                    </p>
                  </div>
                </div>

                <div className="depth-hover-card flex items-start gap-4 rounded-xl bg-navy-midnight p-4 text-white">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-electric-yellow font-display text-sm font-bold text-navy-midnight">
                    03
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">
                      Opportunities, Recognition &amp; Governance
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-neutral-light/80">
                      Rule-based opportunity matching, peer recognition, and
                      complete audit logs ensure transparent progression.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Platform capabilities                                                      */
/* -------------------------------------------------------------------------- */

interface Capability {
  key: LandingModuleKey | null;
  index: string;
  title: string;
  copy: string;
  className: string;
  iconClassName: string;
  iconBackground: string;
  dark?: boolean;
  action?: string;
  icon: ReactNode;
}

const CAPABILITIES: Capability[] = [
  {
    key: 'overview',
    index: '01 / MODULE',
    title: 'Overview Dashboard',
    copy: 'Gain a clear view of workforce performance and organizational insights across departments, capabilities, and active development plans.',
    className:
      'capability-card module-stagger-card md:col-span-7 rounded-2xl bg-navy-midnight text-white shadow-consulting-card border border-navy-deep',
    iconClassName: 'bg-navy-deep border border-navy-slate text-electric-yellow',
    iconBackground: '',
    dark: true,
    action: 'Preview Overview Screen',
    icon: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
  },
  {
    key: 'directory',
    index: '02 / MODULE',
    title: 'Employee Directory',
    copy: 'Manage employee profiles, departments and workforce information in one structured, searchable organizational repository.',
    className:
      'capability-card module-stagger-card md:col-span-5 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-neutral-light text-navy-midnight',
    iconBackground: '',
    action: 'Preview Directory Screen',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
      />
    ),
  },
  {
    key: 'skills',
    index: '03',
    title: 'Skills Intelligence',
    copy: 'Understand employee capabilities and identify skill gaps across roles, functions, and strategic initiatives.',
    className:
      'capability-card module-stagger-card md:col-span-4 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-electric-gold/60 text-navy-midnight',
    iconBackground: '',
    dark: false,
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
      />
    ),
  },
  {
    key: 'growth',
    index: '04',
    title: 'Growth Plans',
    copy: 'Turn development goals into structured learning journeys with measurable milestones and progress reviews.',
    className:
      'capability-card module-stagger-card md:col-span-4 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-neutral-light text-navy-midnight',
    iconBackground: '',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.25 18L9 11.25l4.306 4.307a11.95 11.95 0 015.814-5.519l2.74-1.22m0 0l-5.94-2.28m5.94 2.28l-2.28 5.941"
      />
    ),
  },
  {
    key: 'workload',
    index: '05',
    title: 'Workload Pulse',
    copy: 'Understand workload patterns, team capacity and employee check-ins to maintain sustainable delivery.',
    className:
      'capability-card module-stagger-card md:col-span-4 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-neutral-light text-navy-midnight',
    iconBackground: '',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 12h3l2.25-6 4.5 12 2.25-6h4.5" />,
  },
  {
    key: 'opportunities',
    index: '06 / RULE-BASED',
    title: 'Opportunity Matcher',
    copy: 'Connect employees with relevant internal opportunities based on deterministic skill rules and role suitability.',
    className:
      'capability-card module-stagger-card md:col-span-5 rounded-2xl bg-navy-deep text-white shadow-consulting-card border border-navy-slate',
    iconClassName: 'bg-navy-midnight text-electric-yellow',
    iconBackground: '',
    dark: true,
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244"
      />
    ),
  },
  {
    key: 'recognition',
    index: '07',
    title: 'Recognition Hub',
    copy: 'Recognize employee contributions and achievements with visible, structured organizational appreciation.',
    className:
      'capability-card module-stagger-card md:col-span-4 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-electric-gold/60 text-navy-midnight',
    iconBackground: '',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z"
      />
    ),
  },
  {
    key: 'audit',
    index: '08',
    title: 'Audit History',
    copy: 'Maintain visibility and accountability through verifiable activity records across all modules.',
    className:
      'capability-card module-stagger-card md:col-span-3 rounded-2xl bg-white shadow-consulting-card border border-neutral-border hover:border-navy-midnight/30',
    iconClassName: 'bg-neutral-light text-navy-midnight',
    iconBackground: '',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    ),
  },
];

export function CapabilitiesSection({ actions }: { actions: LandingActions }) {
  return (
    <section
      id="platform"
      className="consulting-grid-bg relative scroll-mt-24 overflow-hidden bg-neutral-ivory py-24 lg:py-32"
    >
      <div
        data-parallax-speed="-0.14"
        className="parallax-layer pointer-events-none absolute -left-24 top-1/3 h-80 w-80 rounded-full bg-electric-gold/25 blur-3xl"
      />
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="reveal-section max-w-3xl space-y-4">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-navy-deep">
            Platform Capabilities
          </span>
          <h2 className="font-display text-3xl font-extrabold leading-tight text-navy-midnight sm:text-4xl lg:text-[2.85rem]">
            One Platform. <Counter target={8} /> Connected Capabilities.
          </h2>
          <p className="text-base leading-relaxed text-neutral-muted sm:text-lg">
            Every module in KARYASETU shares a unified workforce model —
            eliminating disconnected spreadsheets and fragmented talent processes.
          </p>
        </div>

        <div id="capabilitiesGrid" className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-12">
          {CAPABILITIES.map((capability) => {
            const headingClass = capability.dark
              ? 'text-white group-hover:text-electric-yellow'
              : 'text-navy-midnight group-hover:text-navy-deep';
            return (
              <button
                key={capability.title}
                type="button"
                onClick={() =>
                  capability.key && actions.onJumpToShowcase(capability.key)
                }
                className={`${capability.className} group flex flex-col justify-between p-7 text-left sm:p-8`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${capability.iconClassName}`}
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      {capability.icon}
                    </svg>
                  </div>
                  <span
                    className={`font-mono text-xs ${
                      capability.dark
                        ? 'text-electric-gold/80'
                        : 'text-neutral-muted'
                    }`}
                  >
                    {capability.index}
                  </span>
                </div>
                <div className={capability.key === 'overview' ? 'mt-8' : 'mt-6'}>
                  <h3
                    className={`font-display font-bold transition-colors ${
                      capability.key === 'overview' ||
                      capability.key === 'opportunities'
                        ? 'text-2xl'
                        : 'text-xl'
                    } ${headingClass}`}
                  >
                    {capability.title}
                  </h3>
                  <p
                    className={`mt-2 text-sm leading-relaxed ${
                      capability.dark
                        ? 'text-neutral-light/85'
                        : 'text-neutral-muted'
                    }`}
                  >
                    {capability.copy}
                  </p>
                </div>
                {capability.action ? (
                  <div
                    className={`mt-6 flex items-center justify-between border-t pt-4 text-xs font-semibold ${
                      capability.dark
                        ? 'border-navy-deep text-electric-yellow'
                        : 'border-neutral-light text-navy-midnight'
                    }`}
                  >
                    <span>{capability.action}</span>
                    <span className="transition-transform group-hover:translate-x-1">→</span>
                  </div>
                ) : (
                  <span className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-navy-deep opacity-70 transition-opacity group-hover:opacity-100">
                    Inspect module
                    <span className="transition-transform group-hover:translate-x-1">→</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Why KARYASETU                                                              */
/* -------------------------------------------------------------------------- */

const BENEFITS = [
  {
    title: 'Greater Workforce Visibility',
    copy: 'Consolidate employee profiles, department structures, and team workload check-ins into one clear operational view.',
    icon: (
      <>
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M2.25 12s3.75-6.75 9.75-6.75S21.75 12 21.75 12s-3.75 6.75-9.75 6.75S2.25 12 2.25 12z"
        />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    iconClass: 'bg-navy-midnight text-electric-yellow',
  },
  {
    title: 'Skills-Based Development',
    copy: 'Identify real capability gaps across teams and translate career aspirations into structured, milestone-driven growth plans.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
      />
    ),
    iconClass: 'bg-navy-deep text-electric-gold',
  },
  {
    title: 'Smarter Opportunity Discovery',
    copy: 'Connect employees with internal roles and project opportunities using transparent, rule-based skill and suitability matching.',
    icon: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
      </>
    ),
    iconClass: 'bg-electric-gold/70 text-navy-midnight',
  },
  {
    title: 'Transparent Workforce Insights',
    copy: 'Build organizational trust through visible recognition records, clear suitability rules, and verifiable audit history logs.',
    icon: (
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12.75L11.25 15 15 9.75M12 3l7.5 3v6c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3z"
      />
    ),
    iconClass: 'bg-neutral-light text-navy-midnight',
  },
];

export function BenefitsSection({ actions }: { actions: LandingActions }) {
  return (
    <section id="about" className="scroll-mt-24 bg-neutral-ivory py-24 lg:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="reveal-section space-y-5 lg:col-span-5">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-navy-deep">
              Why KARYASETU
            </span>
            <h2 className="font-display text-3xl font-extrabold leading-[1.12] text-navy-midnight sm:text-4xl lg:text-[2.75rem]">
              Designed for a More Connected Workforce.
            </h2>
            <p className="text-base leading-relaxed text-neutral-muted sm:text-lg">
              Built for organizations that treat workforce capability and internal
              talent mobility as long-term strategic advantages.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => actions.onScrollTo('experience')}
                className="inline-flex items-center gap-2 border-b-2 border-electric-yellow pb-1 text-sm font-bold text-navy-midnight transition-colors hover:text-navy-deep"
              >
                <span>Explore all eight platform modules</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>

          <div id="benefitsGrid" className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:col-span-7">
            {BENEFITS.map((benefit) => (
              <div
                key={benefit.title}
                className="benefit-stagger-card depth-hover-card rounded-2xl border border-neutral-border bg-white p-7 shadow-consulting-card"
              >
                <div
                  className={`mb-5 flex h-11 w-11 items-center justify-center rounded-lg ${benefit.iconClass}`}
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    {benefit.icon}
                  </svg>
                </div>
                <h3 className="font-display text-xl font-bold text-navy-midnight">
                  {benefit.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-neutral-muted">
                  {benefit.copy}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Final CTA                                                                  */
/* -------------------------------------------------------------------------- */

export function FinalCtaSection({ actions }: { actions: LandingActions }) {
  return (
    <section id="final-cta" className="bg-neutral-ivory px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <div className="mx-auto max-w-7xl">
        <div
          id="finalCtaBanner"
          className="reveal-section navy-grid-bg relative overflow-hidden rounded-3xl border border-navy-deep bg-navy-midnight px-6 py-16 shadow-architectural-lg sm:px-14 sm:py-20 lg:py-24"
        >
          <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-navy-deep via-electric-yellow to-electric-gold" />
          <div
            data-parallax-speed="0.12"
            className="parallax-layer pointer-events-none absolute -bottom-20 -right-20 h-80 w-80 rounded-full border border-electric-gold/15"
          />
          <div
            data-parallax-speed="-0.08"
            className="parallax-layer pointer-events-none absolute -bottom-10 -right-10 h-56 w-56 rounded-full border border-electric-yellow/20"
          />

          <div className="relative z-10 mx-auto max-w-3xl space-y-6 text-center">
            <span className="inline-flex items-center gap-2 rounded-md border border-navy-slate bg-navy-deep/80 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.2em] text-electric-gold">
              Enterprise Workforce Platform
            </span>
            <h2 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-4xl lg:text-5xl">
              Unlock the Potential Within Your Workforce.
            </h2>
            <p className="mx-auto max-w-2xl text-base leading-relaxed text-neutral-light/85 sm:text-lg">
              Bring people, skills and opportunities together with KARYASETU.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
              <button
                type="button"
                onClick={actions.onEnterApp}
                className="inline-flex items-center justify-center gap-2.5 rounded-xl bg-electric-yellow px-8 py-4 text-sm font-bold text-navy-midnight shadow-yellow-cta transition-all duration-200 hover:-translate-y-0.5 hover:bg-electric-gold sm:text-base"
              >
                <span>{actions.authenticated ? 'Open Workspace' : 'Sign In to KARYASETU'}</span>
                <ArrowRight size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={actions.onEnterApp}
                className="inline-flex items-center justify-center rounded-xl border border-navy-slate bg-navy-deep/80 px-7 py-4 text-sm font-semibold text-white transition-colors hover:bg-navy-deep sm:text-base"
              >
                View Dashboard
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
