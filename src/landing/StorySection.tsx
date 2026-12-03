import { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/cn';

const STAGES = [
  {
    number: '01',
    name: 'Understand',
    badge: '3 Modules',
    badgeClass: 'bg-neutral-light text-navy-midnight',
    numberClass: 'bg-navy-midnight text-electric-yellow',
    copy: 'Discover employee capabilities, skills and workforce needs. Establish a clear baseline of departmental roles, verified competencies, and team workload check-ins.',
    tags: ['Employee Directory', 'Skills Intelligence', 'Workload Pulse'],
    tagClass: 'bg-neutral-ivory',
  },
  {
    number: '02',
    name: 'Develop',
    badge: 'Structured Journeys',
    badgeClass: 'bg-electric-gold/60 text-navy-midnight',
    numberClass: 'bg-navy-deep text-electric-gold',
    copy: 'Create growth plans, identify gaps and support professional development. Translate role capability gaps into sequenced learning milestones with clear review checkpoints.',
    tags: ['Skill Gap Analysis', 'Growth Plans', 'Learning Milestones'],
    tagClass: 'bg-white',
  },
  {
    number: '03',
    name: 'Connect',
    badge: 'Transparent Mobility',
    badgeClass: 'bg-navy-midnight text-electric-yellow',
    numberClass: 'bg-electric-yellow text-navy-midnight',
    copy: 'Match talent with opportunities and recognize meaningful contributions. Connect employees with internal roles using rule-based suitability evaluation and log every milestone transparently.',
    tags: ['Opportunity Matcher', 'Recognition Hub', 'Audit History'],
    tagClass: 'bg-white',
  },
];

const STAGE_TITLES = [
  'Stage 01 · Understand',
  'Stage 02 · Develop',
  'Stage 03 · Connect',
];

export function StorySection() {
  const [activeStage, setActiveStage] = useState(0);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const cards = cardRefs.current.filter((card): card is HTMLDivElement => Boolean(card));
    if (cards.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveStage(Number((entry.target as HTMLElement).dataset.storyIndex ?? 0));
          }
        }
      },
      { rootMargin: '-32% 0px -42% 0px', threshold: 0.15 }
    );
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, []);

  const scrollToStage = (index: number) => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cardRefs.current[index]?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  };

  return (
    <section
      id="how-it-works"
      className="relative scroll-mt-24 border-b border-neutral-border bg-white py-24 lg:py-32"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="reveal-section space-y-6 lg:sticky lg:top-28 lg:col-span-5">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-navy-deep">
              Operating Methodology
            </span>
            <h2 className="font-display text-3xl font-extrabold leading-[1.12] text-navy-midnight sm:text-4xl lg:text-[2.75rem]">
              From Workforce Understanding to Workforce Growth.
            </h2>
            <p className="text-base leading-relaxed text-neutral-muted sm:text-lg">
              A clear, repeatable progression that turns workforce visibility into
              meaningful career mobility across three connected stages.
            </p>

            <div className="space-y-3 pt-4">
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-navy-deep">
                <span>Connected Journey</span>
                <span className="rounded bg-electric-gold/60 px-2.5 py-0.5 text-navy-midnight">
                  {STAGE_TITLES[activeStage]}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-light">
                <div
                  className="h-full rounded-full bg-navy-midnight transition-all duration-300"
                  style={{ width: `${((activeStage + 1) / 3) * 100}%` }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-xs font-semibold">
                {STAGES.map((stage, index) => (
                  <button
                    key={stage.number}
                    type="button"
                    onClick={() => scrollToStage(index)}
                    className={cn(
                      'rounded-lg px-2.5 py-2 text-left transition-colors',
                      index === activeStage
                        ? 'bg-navy-midnight text-electric-yellow'
                        : 'border border-neutral-border bg-neutral-ivory text-navy-deep'
                    )}
                  >
                    {stage.number}. {stage.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="relative space-y-10 pl-6 sm:pl-10 lg:col-span-7">
            <div className="absolute bottom-6 left-2 top-6 w-[2px] bg-neutral-border sm:left-3.5">
              <div
                className="h-full w-full origin-top bg-navy-midnight transition-transform duration-150"
                style={{ transform: `scaleY(${(activeStage + 1) / 3})` }}
              />
            </div>

            {STAGES.map((stage, index) => (
              <div
                key={stage.number}
                ref={(element) => {
                  cardRefs.current[index] = element;
                }}
                data-story-index={index}
                className={cn(
                  'story-step-card relative rounded-2xl border border-neutral-border bg-neutral-ivory p-7 sm:p-9',
                  index === activeStage && 'is-active-stage'
                )}
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div
                      className={cn(
                        'flex h-12 w-12 items-center justify-center rounded-xl font-display text-lg font-extrabold shadow-xs',
                        stage.numberClass
                      )}
                    >
                      {stage.number}
                    </div>
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-[0.18em] text-navy-deep">
                        Stage {['One', 'Two', 'Three'][index]}
                      </span>
                      <h3 className="font-display text-2xl font-bold text-navy-midnight">
                        {stage.name}
                      </h3>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'hidden rounded-md px-3 py-1 text-xs font-semibold sm:inline-block',
                      stage.badgeClass
                    )}
                  >
                    {stage.badge}
                  </span>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-neutral-muted sm:text-base">
                  {stage.copy}
                </p>
                <div className="mt-6 flex flex-wrap gap-2 border-t border-neutral-border pt-4 text-xs font-medium text-navy-midnight">
                  {stage.tags.map((tag) => (
                    <span
                      key={tag}
                      className={cn('rounded-md border border-neutral-border px-3 py-1', stage.tagClass)}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
