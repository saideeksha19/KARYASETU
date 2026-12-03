import type { ReactNode } from 'react';

export type LandingModuleKey =
  | 'overview'
  | 'directory'
  | 'skills'
  | 'growth'
  | 'workload'
  | 'opportunities'
  | 'recognition'
  | 'audit';

export interface LandingModuleScreen {
  key: LandingModuleKey;
  title: string;
  subtitle: string;
  badge: string;
  body: ReactNode;
}

/**
 * Marketing descriptions of the eight real KARYASETU modules. These are
 * descriptive product copy, not live figures or sample records.
 */
export const MODULE_SCREENS: Record<LandingModuleKey, LandingModuleScreen> = {
  overview: {
    key: 'overview',
    title: 'Overview Dashboard',
    subtitle:
      'Consolidated workforce structure, active capability health, and organizational readiness',
    badge: 'Module 01 · Executive View',
    body: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Organizational Topology
          </span>
          <h4 className="mt-1 font-display text-lg font-bold text-navy-midnight">
            Department &amp; Role Alignment
          </h4>
          <p className="mt-2 text-xs leading-relaxed text-neutral-muted">
            Unified view of reporting structures, active role definitions, and
            cross-functional team composition.
          </p>
        </div>
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Capability Coverage
          </span>
          <h4 className="mt-1 font-display text-lg font-bold text-navy-midnight">
            Skill Readiness Summary
          </h4>
          <p className="mt-2 text-xs leading-relaxed text-neutral-muted">
            Current visibility into verified core competencies and priority skill
            gaps across business units.
          </p>
        </div>
        <div className="rounded-xl bg-navy-midnight p-4 text-white">
          <span className="text-[11px] font-bold uppercase tracking-wider text-electric-yellow">
            Mobility &amp; Governance
          </span>
          <h4 className="mt-1 font-display text-lg font-bold">
            Connected Action Stream
          </h4>
          <p className="mt-2 text-xs leading-relaxed text-neutral-light/80">
            Direct links to active growth plans, rule-based internal role
            matches, and recent audit entries.
          </p>
        </div>
      </div>
    ),
  },
  directory: {
    key: 'directory',
    title: 'Employee Directory',
    subtitle:
      'Structured employee profiles, departmental reporting lines, and role metadata',
    badge: 'Module 02 · Workforce Records',
    body: (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-border pb-3">
          <span className="text-xs font-bold uppercase tracking-wider text-navy-deep">
            Structured Profile Schema
          </span>
          <span className="rounded bg-neutral-light px-2.5 py-1 text-xs font-semibold text-navy-midnight">
            Department · Role · Location · Skill Tags
          </span>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
            <h4 className="font-display text-base font-bold text-navy-midnight">
              Departmental Hierarchy
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
              Filter and navigate teams by department, function, reporting
              manager, and role level without fragmented spreadsheets.
            </p>
          </div>
          <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
            <h4 className="font-display text-base font-bold text-navy-midnight">
              Unified Talent Profile
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
              Every employee record links directly to verified skills, active
              growth milestones, workload pulse check-ins, and recognitions.
            </p>
          </div>
        </div>
      </div>
    ),
  },
  skills: {
    key: 'skills',
    title: 'Skills Intelligence',
    subtitle:
      'Capability mapping, proficiency tracking, and structured skill-gap identification',
    badge: 'Module 03 · Capability Matrix',
    body: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Role vs. Current Proficiency
          </span>
          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold text-navy-midnight">
              <span>Enterprise Architecture</span>
              <span>Target Met</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-neutral-light">
              <div className="h-full w-5/6 bg-navy-midnight" />
            </div>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-xs font-semibold text-navy-midnight">
              <span>Data Governance &amp; Compliance</span>
              <span className="text-amber-700">Development Priority</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-neutral-light">
              <div className="h-full w-3/5 bg-electric-yellow" />
            </div>
          </div>
        </div>
        <div className="flex flex-col justify-between rounded-xl border border-neutral-border bg-white p-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
              Actionable Gap Resolution
            </span>
            <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
              Direct Link to Growth Plans
            </h4>
            <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
              Identified skill gaps feed directly into structured development
              journeys and deterministic opportunity eligibility rules.
            </p>
          </div>
          <div className="border-t border-neutral-light pt-3 text-xs font-semibold text-navy-deep">
            Taxonomy-driven competency model
          </div>
        </div>
      </div>
    ),
  },
  growth: {
    key: 'growth',
    title: 'Growth Plans',
    subtitle:
      'Milestone-based development journeys aligned with organizational capability needs',
    badge: 'Module 04 · Career Progression',
    body: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase text-navy-deep">
            Step 01 · Baseline
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Target Role &amp; Skill Goals
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Define target competencies based on current skill gap diagnostics and
            career progression tracks.
          </p>
        </div>
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase text-navy-deep">
            Step 02 · Execution
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Structured Learning Milestones
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Break long-term growth objectives into verifiable learning tasks,
            practical assignments, and review dates.
          </p>
        </div>
        <div className="rounded-xl border border-electric-yellow bg-electric-gold/40 p-4">
          <span className="text-[11px] font-bold uppercase text-navy-midnight">
            Step 03 · Verification
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Skill Profile Update
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-navy-deep">
            Completed milestones update verified employee capabilities and unlock
            new internal opportunity matches.
          </p>
        </div>
      </div>
    ),
  },
  workload: {
    key: 'workload',
    title: 'Workload Pulse',
    subtitle:
      'Regular capacity check-ins and workload balance visibility across teams',
    badge: 'Module 05 · Capacity Health',
    body: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Structured Pulse Check-Ins
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Sustainable Allocation Visibility
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Capture periodic workload check-ins from team members to surface
            over-allocation early and maintain operational balance.
          </p>
        </div>
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Availability Context
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Informed Project Staffing
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Workload status informs Opportunity Matcher readiness so employees
            are matched with stretch assignments when capacity allows.
          </p>
        </div>
      </div>
    ),
  },
  opportunities: {
    key: 'opportunities',
    title: 'Opportunity Matcher',
    subtitle:
      'Deterministic, rule-based matching connecting verified skills with internal opportunities',
    badge: 'Module 06 · Rule-Based Mobility',
    body: (
      <div className="space-y-3 rounded-xl bg-navy-midnight p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-electric-yellow">
            Transparent Rule Evaluation
          </span>
          <span className="rounded bg-navy-deep px-2.5 py-0.5 text-xs font-semibold text-electric-gold">
            Deterministic Criteria
          </span>
        </div>
        <h4 className="font-display text-lg font-bold">
          Explainable Internal Opportunity Matching
        </h4>
        <p className="text-xs leading-relaxed text-neutral-light/85 sm:text-sm">
          KARYASETU evaluates internal roles and project openings against explicit
          skill requirements, proficiency thresholds, and workload availability —
          providing clear, auditable reasons for every match without opaque
          black-box scoring.
        </p>
      </div>
    ),
  },
  recognition: {
    key: 'recognition',
    title: 'Recognition Hub',
    subtitle:
      'Structured peer and leadership recognition tied to organizational values and impact',
    badge: 'Module 07 · Culture & Contribution',
    body: (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Visible Contributions
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Structured Appreciation Records
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Recognize project delivery, mentorship, and cross-team collaboration
            in a shared organizational feed.
          </p>
        </div>
        <div className="rounded-xl border border-neutral-border bg-neutral-ivory p-4">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Profile Integration
          </span>
          <h4 className="mt-1 font-display text-base font-bold text-navy-midnight">
            Connected to Talent Records
          </h4>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-muted">
            Recognition entries remain attached to employee profiles to support
            objective performance and growth reviews.
          </p>
        </div>
      </div>
    ),
  },
  audit: {
    key: 'audit',
    title: 'Audit History',
    subtitle:
      'Chronological activity records ensuring governance, accountability, and transparency',
    badge: 'Module 08 · Enterprise Governance',
    body: (
      <div className="space-y-2.5 rounded-xl border border-neutral-border bg-neutral-ivory p-4">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-navy-deep">
            Verifiable Activity Trail
          </span>
          <span className="font-mono text-xs text-neutral-muted">
            Timestamp · Actor · Action · Module
          </span>
        </div>
        <p className="text-xs leading-relaxed text-neutral-muted sm:text-sm">
          Every profile update, skill verification, growth plan milestone,
          opportunity match action, and recognition entry is recorded in an
          append-only chronological audit trail for organizational accountability.
        </p>
      </div>
    ),
  },
};

export const MODULE_ORDER: LandingModuleKey[] = [
  'overview',
  'directory',
  'skills',
  'growth',
  'workload',
  'opportunities',
  'recognition',
  'audit',
];

export const MODULE_TABS: Array<{ key: LandingModuleKey; label: string }> = [
  { key: 'overview', label: 'Overview' },
  { key: 'directory', label: 'Employee Directory' },
  { key: 'skills', label: 'Skills Intelligence' },
  { key: 'growth', label: 'Growth Plans' },
  { key: 'workload', label: 'Workload Pulse' },
  { key: 'opportunities', label: 'Opportunity Matcher' },
  { key: 'recognition', label: 'Recognition Hub' },
  { key: 'audit', label: 'Audit History' },
];
