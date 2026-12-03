import { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import type { LandingActions } from './types';

export function LandingHero({ actions }: { actions: LandingActions }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const frame = frameRef.current;
    if (!stage || !frame) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const onMove = (event: MouseEvent) => {
      if (window.innerWidth < 1024) return;
      const rect = stage.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      frame.style.transform = `rotateY(${(-4.5 + nx * 5).toFixed(2)}deg) rotateX(${(2 - ny * 4).toFixed(2)}deg)`;
    };
    const onLeave = () => {
      if (window.innerWidth < 1024) return;
      frame.style.transform = '';
    };

    stage.addEventListener('mousemove', onMove);
    stage.addEventListener('mouseleave', onLeave);
    return () => {
      stage.removeEventListener('mousemove', onMove);
      stage.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return (
    <section
      id="top"
      className="consulting-grid-bg relative overflow-hidden bg-neutral-ivory pb-20 pt-28 lg:pb-28 lg:pt-36"
    >
      <canvas
        id="heroArchCanvas"
        className="pointer-events-none absolute right-0 top-0 hidden h-full w-3/5 opacity-65 lg:block"
        aria-hidden="true"
      />

      <div
        data-parallax-speed="0.18"
        className="parallax-layer pointer-events-none absolute right-1/4 top-16 h-[28rem] w-[28rem] rounded-full bg-electric-gold/30 blur-3xl"
      />
      <div
        data-parallax-speed="-0.12"
        className="parallax-layer pointer-events-none absolute -bottom-16 left-12 hidden h-72 w-72 rounded-full border border-navy-deep/10 lg:block"
      />

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10">
          <div className="space-y-7 lg:col-span-5">
            <div className="hero-stagger inline-flex items-center gap-2.5 rounded-md border border-neutral-border bg-white px-3.5 py-1.5 shadow-xs">
              <span className="h-2 w-2 rounded-xs bg-electric-yellow" />
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-navy-deep">
                Workforce Intelligence Platform
              </span>
            </div>

            <h1 className="hero-stagger font-display text-4xl font-extrabold leading-[1.1] tracking-tight text-navy-midnight sm:text-5xl lg:text-[3.35rem]">
              Build Stronger Workforces. Unlock Greater Potential.
            </h1>

            <p className="hero-stagger max-w-xl text-base leading-relaxed text-neutral-muted sm:text-lg">
              KARYASETU brings people, skills, growth and opportunities together
              through a connected workforce intelligence platform.
            </p>

            <div className="hero-stagger flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => actions.onScrollTo('platform')}
                className="inline-flex items-center justify-center gap-2.5 rounded-lg bg-navy-midnight px-7 py-3.5 text-sm font-semibold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-navy-deep sm:text-base"
              >
                <span>Explore the Platform</span>
                <ArrowRight size={16} className="text-electric-yellow" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={actions.onOpenDemo}
                className="inline-flex items-center justify-center gap-2.5 rounded-lg border border-neutral-border bg-white px-6 py-3.5 text-sm font-semibold text-navy-midnight transition-all duration-200 hover:-translate-y-0.5 hover:bg-neutral-light sm:text-base"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-electric-gold/60 text-navy-midnight">
                  <svg className="ml-0.5 h-3 w-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z" />
                  </svg>
                </span>
                <span>Watch Demo</span>
              </button>
            </div>

            <div className="hero-stagger flex items-center justify-between gap-4 border-t border-neutral-border pt-5">
              <div className="flex items-center gap-3">
                <span className="h-5 w-1 rounded-full bg-electric-yellow" />
                <p className="text-sm font-semibold tracking-wide text-navy-deep">
                  One connected platform.{' '}
                  <span className="font-extrabold text-navy-midnight">8</span>{' '}
                  powerful capabilities.
                </p>
              </div>
              <span className="hidden items-center gap-1.5 font-mono text-[11px] text-neutral-muted sm:inline-flex">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-electric-yellow" />
                3 Stages · <span className="font-semibold text-navy-midnight">8</span> Modules
              </span>
            </div>
          </div>

          <div ref={stageRef} className="hero-perspective-stage lg:col-span-7">
            <div
              ref={frameRef}
              id="heroDashboardFrame"
              className="hero-dashboard-frame relative rounded-2xl border border-navy-deep bg-navy-midnight p-2 shadow-architectural-lg sm:p-3"
            >
              <div className="flex items-center justify-between border-b border-navy-deep/80 px-4 py-2.5 text-xs text-neutral-light/80">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-electric-yellow" />
                  <span className="h-2.5 w-2.5 rounded-full bg-navy-slate" />
                  <span className="h-2.5 w-2.5 rounded-full bg-navy-slate" />
                  <span className="ml-2 font-mono text-[11px] text-neutral-light/70">
                    workspace.karyasetu.io / dashboard
                  </span>
                </div>
                <span className="rounded bg-navy-deep px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-electric-gold">
                  Unified Workspace
                </span>
              </div>

              <div className="mt-2 overflow-hidden rounded-xl border border-neutral-border bg-neutral-ivory">
                <div className="grid grid-cols-12">
                  <div className="hidden flex-col justify-between border-r border-navy-deep bg-navy-midnight p-3.5 text-white sm:col-span-3 sm:flex">
                    <div className="space-y-1">
                      <div className="rounded-md bg-navy-deep px-2.5 py-1.5 text-[11px] font-bold text-electric-yellow">
                        Overview
                      </div>
                      {['Directory', 'Skills Intel', 'Growth Plans', 'Workload', 'Opportunities'].map(
                        (item) => (
                          <div
                            key={item}
                            className="rounded-md px-2.5 py-1.5 text-[11px] font-medium text-neutral-light/75"
                          >
                            {item}
                          </div>
                        )
                      )}
                    </div>
                    <div className="border-t border-navy-deep/80 pt-4">
                      <span className="block text-[10px] uppercase tracking-wider text-electric-gold/80">
                        Governance
                      </span>
                      <span className="text-[11px] text-neutral-light/70">
                        Audit History Active
                      </span>
                    </div>
                  </div>

                  <div className="col-span-12 space-y-4 p-4 sm:col-span-9 sm:p-5">
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                      <div className="depth-hover-card rounded-xl border border-neutral-border bg-white p-3.5 shadow-xs">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
                            Workforce Overview
                          </span>
                          <span className="rounded bg-neutral-light px-2 py-0.5 text-[10px] font-semibold text-navy-midnight">
                            Active Structure
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-neutral-muted">
                          Departmental directories, role hierarchies, and active
                          capability profiles synchronized across teams.
                        </p>
                        <div className="mt-3 flex items-center justify-between border-t border-neutral-light pt-2.5 text-[11px]">
                          <span className="font-medium text-navy-midnight">
                            Connected Modules
                          </span>
                          <span className="font-bold text-navy-deep">
                            8 Integrated Views
                          </span>
                        </div>
                      </div>

                      <div className="depth-hover-card rounded-xl border border-neutral-border bg-white p-3.5 shadow-xs">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
                            Growth Plans
                          </span>
                          <span className="rounded bg-electric-gold/60 px-2 py-0.5 text-[10px] font-semibold text-navy-midnight">
                            Structured Paths
                          </span>
                        </div>
                        <p className="text-xs leading-relaxed text-neutral-muted">
                          Individual development goals organized into
                          milestone-based learning journeys linked to target
                          competencies.
                        </p>
                        <div className="mt-3 flex items-center gap-2 border-t border-neutral-light pt-2.5">
                          {['Skill Milestones', 'Mentor Check-ins'].map((tag) => (
                            <span
                              key={tag}
                              className="rounded border border-neutral-border bg-neutral-ivory px-2 py-0.5 text-[10px] font-medium text-navy-midnight"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-12">
                      <div className="depth-hover-card space-y-2.5 rounded-xl border border-neutral-border bg-white p-3.5 shadow-xs sm:col-span-7">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
                            Skills Intelligence
                          </span>
                          <span className="text-[10px] text-neutral-muted">
                            Capability &amp; Gap Matrix
                          </span>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <div className="mb-1 flex justify-between text-[11px] font-medium text-navy-midnight">
                              <span>Systems Architecture</span>
                              <span className="text-navy-deep">Core Strength</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-light">
                              <div
                                className="hero-skill-bar h-full origin-left rounded-full bg-navy-midnight"
                                data-bar-width="84%"
                                style={{ width: '84%' }}
                              />
                            </div>
                          </div>
                          <div>
                            <div className="mb-1 flex justify-between text-[11px] font-medium text-navy-midnight">
                              <span>Data Governance &amp; Analytics</span>
                              <span className="font-semibold text-amber-700">
                                Priority Gap
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-light">
                              <div
                                className="hero-skill-bar h-full origin-left rounded-full bg-electric-yellow"
                                data-bar-width="58%"
                                style={{ width: '58%' }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="depth-hover-card flex flex-col justify-between rounded-xl border border-neutral-border bg-white p-3.5 shadow-xs sm:col-span-5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
                            Workload Pulse
                          </span>
                          <span className="h-2 w-2 rounded-full bg-electric-yellow" />
                        </div>
                        <svg viewBox="0 0 180 54" className="my-1 h-14 w-full" fill="none" aria-hidden="true">
                          <path
                            id="heroPulseLine"
                            d="M4 42 C 32 38, 52 22, 84 26 C 114 30, 140 16, 176 18"
                            stroke="#101B35"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeDasharray="220"
                            strokeDashoffset="0"
                          />
                          <path
                            d="M4 42 C 32 38, 52 22, 84 26 C 114 30, 140 16, 176 18 L 176 50 L 4 50 Z"
                            fill="#F8E7A1"
                            fillOpacity="0.45"
                          />
                          <circle cx="84" cy="26" r="3" fill="#243B63" />
                          <circle cx="144" cy="20" r="3.5" fill="#F2C94C" stroke="#101B35" strokeWidth="1.2" />
                        </svg>
                        <span className="text-[10px] font-medium text-neutral-muted">
                          Capacity check-ins &amp; allocation balance
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy-midnight p-3.5 text-white">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-electric-yellow" />
                          <span className="text-[11px] font-bold uppercase tracking-wider text-electric-yellow">
                            Opportunity Matcher
                          </span>
                        </div>
                        <p className="text-xs text-neutral-light/85">
                          Rule-based suitability matching aligns verified employee
                          skill sets with internal project roles.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => actions.onJumpToShowcase('opportunities')}
                        className="rounded-md bg-electric-yellow px-3 py-1.5 text-[11px] font-bold text-navy-midnight transition-colors hover:bg-electric-gold"
                      >
                        Inspect Module →
                      </button>
                    </div>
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
