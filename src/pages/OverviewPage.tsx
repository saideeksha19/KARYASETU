import { useState } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  CalendarDays,
  Download,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import {
  chartPalette,
  DonutChart,
  Gauge,
  HorizontalBars,
  MiniColumns,
  RadarChart,
  StackedBar,
} from '../components/charts';
import { CountUp, Reveal } from '../components/motion';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  PageHeader,
  Progress,
  Segmented,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock } from '../components/ui/dataState';
import { useApp } from '../providers/AppProvider';
import { api } from '../lib/api';
import { downloadCsv, useApiResource } from '../lib/useApiResource';
import { formatNumber, greeting, relativeTime, todayLabel } from '../lib/format';
import type { Tone } from '../types';
import type { OverviewAnalytics } from '../types/api';

const toneColor: Record<Tone, string> = {
  indigo: chartPalette.indigo,
  violet: chartPalette.violet,
  teal: chartPalette.teal,
  amber: chartPalette.amber,
  rose: chartPalette.rose,
  success: '#22c55e',
  neutral: chartPalette.slate,
};

interface OverviewKpi {
  id: string;
  label: string;
  value: number;
  suffix?: string;
  decimals?: number;
  delta?: string;
  deltaLabel: string;
  note: string;
  tone: Tone;
  bar: number;
}

function buildKpis(overview: OverviewAnalytics): OverviewKpi[] {
  const workforce = overview.workforce ?? {
    totalActiveEmployees: 0,
    totalOnLeaveEmployees: 0,
    totalWorkforceCount: 0,
    archivedExcludedCount: 0,
    byDepartment: [],
    recentAdditions: { windowStart: '', windowEnd: '', totalCount: 0 },
  };
  const skills = overview.skillsIntelligence ?? {
    overallAverageCoveragePct: 0,
    totalCatalogSkills: 0,
    overallTargetMetCoveragePct: 0,
    totalSkillAssignments: 0,
  };
  const growth = overview.growthPlans ?? {
    goalCompletionRatePct: 0,
    activeGoals: 0,
    completedGoals: 0,
    totalGoals: 0,
    overdueActiveGoalsCount: 0,
  };
  const workload = overview.workloadPulse ?? {
    overallUtilizationPct: 0,
    distributionSummary: {
      balancedCount: 0,
      underutilizedCount: 0,
      overallocatedCount: 0,
    },
    totalActiveAssignedHours: 0,
    totalWeeklyCapacityHours: 0,
  };
  const dist = workload.distributionSummary ?? { balancedCount: 0, underutilizedCount: 0, overallocatedCount: 0 };
  const wl = workload as any;
  workload.overallUtilizationPct = wl.overallUtilizationPct ?? wl.utilizationPct ?? 0;
  workload.totalActiveAssignedHours = wl.totalActiveAssignedHours ?? wl.activeAssignedHours ?? 0;
  workload.totalWeeklyCapacityHours = wl.totalWeeklyCapacityHours ?? wl.weeklyCapacityHours ?? 0;
  workload.distributionSummary = dist;
  return [
    {
      id: 'workforce',
      label: 'Total workforce',
      value: workforce.totalWorkforceCount,
      delta: `+${workforce.recentAdditions?.totalCount ?? 0}`,
      deltaLabel: 'new in 30 days',
      note: `${workforce.totalActiveEmployees} active · ${workforce.totalOnLeaveEmployees} on leave · ${workforce.archivedExcludedCount} archived excluded`,
      tone: 'indigo',
      bar: 100,
    },
    {
      id: 'coverage',
      label: 'Skills coverage',
      value: skills.overallAverageCoveragePct,
      suffix: '%',
      decimals: 1,
      deltaLabel: `${skills.totalCatalogSkills} catalog skills`,
      note: `${skills.totalSkillAssignments} assignments · target-met ${formatNumber(skills.overallTargetMetCoveragePct, 1)}%`,
      tone: 'teal',
      bar: skills.overallAverageCoveragePct,
    },
    {
      id: 'goals',
      label: 'Goal completion',
      value: growth.goalCompletionRatePct,
      suffix: '%',
      decimals: 1,
      deltaLabel: `${growth.activeGoals} active`,
      note: `${growth.completedGoals} of ${growth.totalGoals} complete · ${growth.overdueActiveGoalsCount} overdue`,
      tone: 'violet',
      bar: growth.goalCompletionRatePct,
    },
    {
      id: 'utilization',
      label: 'Capacity utilization',
      value: workload.overallUtilizationPct,
      suffix: '%',
      decimals: 1,
      deltaLabel: `${dist.overallocatedCount} over capacity`,
      note: `${formatNumber(workload.totalActiveAssignedHours)} of ${formatNumber(workload.totalWeeklyCapacityHours)} weekly hours`,
      tone: 'amber',
      bar: workload.overallUtilizationPct,
    },
  ];
}

function KpiCard({ kpi, index }: { kpi: OverviewKpi; index: number }) {
  return (
    <Reveal delay={index * 0.06}>
      <Card hover className="h-full overflow-hidden p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
              {kpi.label}
            </p>
            <div className="mt-2 flex items-baseline gap-1.5">
              <CountUp
                value={kpi.value}
                decimals={kpi.decimals ?? 0}
                suffix={kpi.suffix ?? ''}
                className="numeric text-[1.7rem] font-extrabold leading-none tracking-[-0.055em] text-[var(--ink)]"
              />
            </div>
          </div>
          {kpi.delta ? (
            <Badge tone={kpi.tone} className="mt-0.5">
              <TrendingUp size={9} />
              {kpi.delta}
            </Badge>
          ) : null}
        </div>
        <div className="mt-3">
          <Progress value={kpi.bar} tone={kpi.tone === 'violet' ? 'amber' : kpi.tone === 'amber' ? 'amber' : 'teal'} />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[9px] leading-relaxed text-[var(--ink-muted)]">{kpi.note}</p>
          <span className="shrink-0 text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-faint)]">
            {kpi.deltaLabel}
          </span>
        </div>
      </Card>
    </Reveal>
  );
}

export function OverviewPage({ navigate }: { navigate: (path: string) => void }) {
  const { user, pushToast } = useApp();
  const [horizon, setHorizon] = useState<'6m' | '12m'>('12m');
  const reduceMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const orbY = useTransform(scrollY, [0, 520], [0, 56]);
  const orbYSlow = useTransform(scrollY, [0, 520], [0, 28]);
  const overview = useApiResource(() => api.overview(), [user?.role]);

  // Handle loading state
  if (overview.loading && !overview.data) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Workforce cockpit" title={`${greeting()}.`} description="Loading live workforce analytics…" />
        <CardsSkeleton />
        <CardsSkeleton count={2} />
      </div>
    );
  }

  // Handle error state
  if (overview.error && !overview.data) {
    return <ErrorBlock error={overview.error} onRetry={overview.reload} />;
  }

  // Handle case where data is null after error/loading finished
  if (!overview.data) return null;

  const data = overview.data;
  const kpis = buildKpis(data);
  const workforce = data.workforce ?? {
    totalActiveEmployees: 0,
    totalOnLeaveEmployees: 0,
    totalWorkforceCount: 0,
    archivedExcludedCount: 0,
    byDepartment: [],
    recentAdditions: { windowStart: '', windowEnd: '', totalCount: 0 },
  };
  const growth = data.growthPlans ?? {
    activeGoals: 0,
    completedGoals: 0,
    totalGoals: 0,
    overdueActiveGoalsCount: 0,
  };
  const workload = data.workloadPulse ?? {
    overallUtilizationPct: 0,
    distributionSummary: {
      balancedCount: 0,
      underutilizedCount: 0,
      overallocatedCount: 0,
    },
    activeWorkforceCount: 0,
    totalActiveAssignedHours: 0,
    totalWeeklyCapacityHours: 0,
    departmentWorkloads: [],
    checkInAggregates: {
      contributorCount: 0,
      averageEnergyLevel: null,
      checkinCount: 0,
      suppressionReason: 'No check-in data available',
      suppressed: true,
    },
  };
  const dist = workload.distributionSummary ?? { balancedCount: 0, underutilizedCount: 0, overallocatedCount: 0 };
  // Normalize workload pulse to a consistent shape for both org and employee views
  const wl = workload as any;
  workload.overallUtilizationPct = wl.overallUtilizationPct ?? wl.utilizationPct ?? 0;
  workload.totalActiveAssignedHours = wl.totalActiveAssignedHours ?? wl.activeAssignedHours ?? 0;
  workload.totalWeeklyCapacityHours = wl.totalWeeklyCapacityHours ?? wl.weeklyCapacityHours ?? 0;
  workload.activeWorkforceCount = wl.activeWorkforceCount ?? 0;
  workload.distributionSummary = dist;
  workload.departmentWorkloads = wl.departmentWorkloads ?? [];
  workload.checkInAggregates = wl.checkInAggregates ?? { contributorCount: 0, averageEnergyLevel: null, checkinCount: 0, suppressionReason: 'No check-in data available', suppressed: true };
  const skills = data.skillsIntelligence ?? {
    overallAverageCoveragePct: 0,
    totalCatalogSkills: 0,
    overallTargetMetCoveragePct: 0,
    totalSkillAssignments: 0,
    departmentCoverage: [],
    topSkills: [],
  };
  const opportunity = data.opportunityIntelligence ?? {
    openOpportunities: 0,
    matchingInsights: {
      totalEligibleOpenMatches: 0,
      topMatches: [],
    },
  };
  // Normalize opportunity intelligence shape for both org and employee views
  const opp = opportunity as any;
  if (!opp.matchingInsights) {
    opp.matchingInsights = {
      totalEligibleOpenMatches: opp.totalMatchingOpportunities ?? 0,
      topMatches: (opp.recommendedMatches ?? []).map((m: any) => ({
        opportunityId: m.opportunityId,
        opportunityTitle: m.opportunityTitle,
        opportunityType: m.opportunityType,
        departmentCode: m.departmentCode,
        employeeId: m.employeeId,
        employeeCode: m.employeeCode,
        employeeName: m.employeeName,
        matchScore: m.matchScore,
        suitabilityStatus: m.suitabilityStatus,
        explanation: m.explanation,
      })),
    };
  }
  opportunity.matchingInsights = opp.matchingInsights;
  opportunity.openOpportunities = opp.openOpportunities ?? 0;

  if (overview.loading) {
    return (
      <div className="space-y-5">
        <PageHeader eyebrow="Workforce cockpit" title={`${greeting()}.`} description="Loading live workforce analytics…" />
        <CardsSkeleton />
        <CardsSkeleton count={2} />
      </div>
    );
  }

  if (overview.error) {
    return <ErrorBlock error={overview.error} onRetry={overview.reload} />;
  }

  const topDepartment = [...(workload.departmentWorkloads || [])].sort(
    (a, b) => b.utilizationPct - a.utilizationPct
  )[0];
  const lowestDepartment = [...(workload.departmentWorkloads || [])].sort(
    (a, b) => a.utilizationPct - b.utilizationPct
  )[0];
  const departmentCount = workforce.byDepartment.length;
  const recentActivity = data.recentActivity ?? { accessible: false, items: [] };
  const recognitionSlots = data.recognition?.recentApproved?.slice(0, 4) || [];
  const radarDepartments = (skills.departmentCoverage || []).slice(0, 6);
  const capabilities = [...(skills.topSkills || [])].slice(0, 3);
  const contributionTotal = Object.values(data.recognition?.byCategory || {}).reduce(
    (sum, value) => sum + (value ?? 0),
    0
  );
  const monthly = (data.recognition?.monthlyTrends || []).slice(
    horizon === '6m' ? -6 : -12
  );

  const exportSnapshot = () => {
    downloadCsv('karyasetu-workforce-snapshot.csv', [
      ['KARYASETU workforce snapshot', data.meta.asOfDate],
      ['Scope', data.meta.scope],
      ['Metric', 'Value', 'Context'],
      ...kpis.map((kpi) => [
        kpi.label,
        `${formatNumber(kpi.value, kpi.decimals ?? 0)}${kpi.suffix ?? ''}`,
        kpi.note,
      ]),
    ]);
    pushToast({ title: 'Snapshot exported', description: 'CSV generated from the live analytical overview.', tone: 'teal' });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={`${todayLabel()} · workforce cockpit`}
        title={
          <>

            {greeting()}, <span className="serif italic text-[var(--accent)]">{user?.fullName.split(' ')[0]}</span>

          </>
        }
        description={`Live ${data.meta.scope}-scoped workforce health, capability and momentum. Archived employees are excluded from every figure.`}
        actions={
          <>
            <Badge tone="teal" dot>Live data</Badge>
            <Badge tone="neutral">
              <CalendarDays size={10} />
              {data.meta.asOfDate}
            </Badge>
            <Button variant="secondary" onClick={exportSnapshot}>
              <Download size={13} />
              Export snapshot
            </Button>
          </>
        }
      />

      <Reveal>
        <div className="hero-panel p-5 sm:p-6">
          {!reduceMotion ? (
            <>

              <motion.div
                className="hero-orb orb-float"
                style={{
                  y: orbY,
                  right: '-4rem',
                  top: '-6rem',
                  width: '16rem',
                  height: '16rem',
                  background: 'rgba(99,102,241,0.22)',
                }}
                aria-hidden="true"
              />
              <motion.div
                className="hero-orb orb-float-slow"
                style={{ y: orbYSlow, right: '8rem', bottom: '-7rem', width: '12rem', height: '12rem', background: 'rgba(124,58,237,0.16)' }}
                aria-hidden="true"
              />
            </>
          ) : null}
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="violet">
                  <Sparkles size={10} />
                  This week's signal
                </Badge>
                <span className="text-[9px] font-bold uppercase tracking-[0.1em] text-[var(--ink-faint)]">
                  {dist.overallocatedCount} profiles above capacity
                </span>
              </div>
              <h2 className="mt-3 max-w-xl text-[1.45rem] font-extrabold leading-[1.18] tracking-[-0.04em] text-[var(--ink)] sm:text-[1.7rem]">
                Skills coverage is {formatNumber(skills.overallAverageCoveragePct, 1)}%, but{' '}
                <span className="serif italic font-normal text-[var(--accent)]">
                  {topDepartment?.departmentName ?? 'the organisation'}
                </span>{' '}
                is carrying the heaviest load.
              </h2>
              <p className="mt-2 max-w-xl text-[0.78rem] leading-relaxed text-[var(--ink-muted)]">
                {topDepartment
                  ? `${topDepartment.departmentName} sits at ${formatNumber(topDepartment.utilizationPct, 1)}% utilization with ${topDepartment.activeTaskCount ?? 0} active tasks. ${growth.overdueActiveGoalsCount} goals are overdue and ${opportunity.openOpportunities} opportunities are open.`
                  : 'No department workload has been recorded yet.'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="chip is-active" onClick={() => navigate('/growth')}>
                  <Target size={11} />
                  {growth.overdueActiveGoalsCount} overdue goals
                </button>
                <button type="button" className="chip" onClick={() => navigate('/workload')}>
                  <Zap size={11} />
                  {dist.overallocatedCount} overallocated profiles
                </button>
                <button type="button" className="chip" onClick={() => navigate('/opportunities')}>
                  <Users size={11} />
                  {opportunity.openOpportunities} open opportunities
                </button>
              </div>
            </div>
            <div className="grid w-full max-w-md grid-cols-3 gap-2 lg:w-auto">
              {[
                {
                  label: 'Utilization',
                  value: workload.overallUtilizationPct,
                  suffix: '%',
                  tone: 'teal' as Tone,
                },
                {
                  label: 'Skill coverage',
                  value: skills.overallAverageCoveragePct,
                  suffix: '%',
                  tone: 'indigo' as Tone,
                },
                {
                  label: 'Goal completion',
                  value: growth.goalCompletionRatePct,
                  suffix: '%',
                  tone: 'violet' as Tone,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-[var(--line)] bg-[var(--surface-raised)]/70 px-3 py-3 shadow-sm backdrop-blur"
                >
                  <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {item.label}
                  </p>
                  <p className="mt-1 numeric text-[1.05rem] font-extrabold text-[var(--ink)]">
                    {formatNumber(item.value, 1)}
                    <span className="ml-0.5 text-[8px] font-bold text-[var(--ink-muted)]">{item.suffix}</span>
                  </p>
                  <div className="mt-2">
                    <div className="h-1 overflow-hidden rounded-full bg-[var(--surface-inset)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, item.value)}%`,
                          background:
                            item.tone === 'teal'
                              ? 'linear-gradient(90deg,#0d9488,#2dd4bf)'
                              : item.tone === 'violet'
                                ? 'linear-gradient(90deg,#a67c00,#f2c94c)'
                                : 'linear-gradient(90deg,#101b35,#324e7b)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Reveal>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi, index) => (
          <KpiCard key={kpi.id} kpi={kpi} index={index} />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-12">
        <Reveal className="xl:col-span-8" delay={0.04}>
          <Card className="h-full">
            <CardHeader
              title="Workforce distribution"
              subtitle="Active headcount by department; on-leave records shown as context."
              action={
                <Segmented
                  ariaLabel="Chart horizon"
                  value={horizon}
                  onChange={setHorizon}
                  options={[
                    { value: '6m', label: '6M' },
                    { value: '12m', label: '12M' },
                  ]}
                />
              }
            />
            <CardBody>
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <span className="numeric text-[1.8rem] font-extrabold tracking-[-0.05em] text-[var(--ink)]">
                    {formatNumber(workforce.totalWorkforceCount)}
                  </span>
                  <span className="ml-2 text-[10px] font-bold text-emerald-500">
                    +{workforce.recentAdditions.totalCount} in 30 days
                  </span>
                </div>
                <div className="flex gap-4 text-[9px] font-semibold text-[var(--ink-muted)]">
                  <span>{workforce.totalActiveEmployees} active</span>
                  <span>{workforce.totalOnLeaveEmployees} on leave</span>
                  <span>{workforce.archivedExcludedCount} archived excluded</span>
                </div>
              </div>
              {workforce.byDepartment.length === 0 ? (
                <p className="py-10 text-center text-[0.72rem] text-[var(--ink-muted)]">No department headcount recorded yet.</p>
              ) : (
                <HorizontalBars
                  items={workforce.byDepartment.map((department) => ({
                    label: department.departmentName,
                    value: department.activeCount,
                    detail: `${department.totalWorkforceCount} total · ${department.onLeaveCount} on leave`,
                    color: 'linear-gradient(90deg,#243b63,#324e7b)',
                  }))}
                />
              )}
              {monthly.length > 1 ? (
                <div className="mt-4 border-t border-[var(--line)] pt-3">
                  <p className="mb-2 text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Recognition momentum · last {monthly.length} months
                  </p>
                  <MiniColumns
                    height={66}
                    items={monthly.map((month) => ({
                      label: month.month.slice(5),
                      value: month.count,
                      color: 'linear-gradient(180deg,#8b5cf6,#4f46e5)',
                    }))}
                  />
                </div>
              ) : null}
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-4" delay={0.08}>
          <Card className="h-full">
            <CardHeader
              title="Workforce composition"
              subtitle="Active and on-leave records; archived employees excluded."
              action={<Badge tone="teal" dot>Live</Badge>}
            />
            <CardBody>
              <DonutChart
                centerLabel="in workforce"
                centerValue={formatNumber(workforce.totalWorkforceCount)}
                segments={[
                  { name: 'Active', value: workforce.totalActiveEmployees, color: chartPalette.indigo },
                  { name: 'On leave', value: workforce.totalOnLeaveEmployees, color: chartPalette.amber },
                ]}
                size={158}
              />
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[var(--line)] pt-3">
                {[
                  { label: 'Departments', value: String(departmentCount) },
                  { label: 'New hires', value: String(workforce.recentAdditions.totalCount) },
                  { label: 'Archived', value: String(workforce.archivedExcludedCount) },
                ].map((item) => (
                  <div key={item.label} className="text-center">
                    <p className="numeric text-[0.95rem] font-extrabold text-[var(--ink)]">{item.value}</p>
                    <p className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                Archived records are retained for governance and excluded from every percentage on this page.
              </p>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-7" delay={0.05}>
          <Card className="h-full">
            <CardHeader
              title="Department performance"
              subtitle="Utilization by department, with skills coverage as context."
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/skills')}>
                  Skills detail
                  <ArrowRight size={11} />
                </Button>
              }
            />
            <CardBody>
              {((workload.departmentWorkloads || [])).length === 0 ? (
                <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No workload recorded yet.</p>
              ) : (
                <HorizontalBars
                  items={(workload.departmentWorkloads || []).map((department) => {
                    const coverage = skills.departmentCoverage.find(
                      (row) => row.departmentId === department.departmentId
                    );
                    return {
                      label: department.departmentName,
                      value: department.utilizationPct,
                      detail: coverage
                        ? `${formatNumber(coverage.avgCoveragePct, 1)}% coverage`
                        : 'no skill targets',
                      color:
                        department.utilizationPct > 90
                          ? 'linear-gradient(90deg,#e11d48,#fb7185)'
                          : department.utilizationPct > 80
                            ? 'linear-gradient(90deg,#243b63,#324e7b)'
                            : 'linear-gradient(90deg,#0d9488,#2dd4bf)',
                    };
                  })}
                />
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
                {topDepartment ? (
                  <Badge tone={topDepartment.utilizationPct > 90 ? 'rose' : 'teal'}>
                    {topDepartment.departmentName} · {formatNumber(topDepartment.utilizationPct, 1)}%
                  </Badge>
                ) : null}
                {lowestDepartment ? (
                  <Badge tone="neutral">
                    {lowestDepartment.departmentName} · {formatNumber(lowestDepartment.utilizationPct, 1)}%
                  </Badge>
                ) : null}
                <span className="text-[9px] text-[var(--ink-muted)]">
                  Balanced range is 50–100% of weekly capacity.
                </span>
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-5" delay={0.09}>
          <Card className="h-full">
            <CardHeader
              title="Workload balance"
              subtitle={`Aggregate capacity signal across ${workload.activeWorkforceCount} people.`}
              action={<Badge tone="teal" dot>Privacy-safe</Badge>}
            />
            <CardBody>
              <div className="grid items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                <Gauge
                  value={workload.overallUtilizationPct}
                  label="utilized"
                  detail={`${formatNumber(workload.totalActiveAssignedHours)} of ${formatNumber(workload.totalWeeklyCapacityHours)} hours`}
                  size={156}
                />
                <div>
                  <StackedBar
                    height={12}
                    segments={[
                      { label: 'Balanced', value: dist.balancedCount, color: chartPalette.teal },
                      { label: 'Under', value: dist.underutilizedCount, color: chartPalette.slate },
                      { label: 'Over', value: dist.overallocatedCount, color: chartPalette.rose },
                    ]}
                  />
                  <div className="mt-4 space-y-2">
                    {[
                      ['Overallocated', dist.overallocatedCount, 'badge--rose'],
                      ['Balanced', dist.balancedCount, 'badge--teal'],
                      ['Underutilized', dist.underutilizedCount, 'badge--neutral'],
                    ].map(([label, value, tone]) => (
                      <div key={String(label)} className="flex items-center justify-between">
                        <span className={`badge ${tone}`}>{label}</span>
                        <span className="numeric text-[0.76rem] font-extrabold text-[var(--ink)]">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                {(workload.checkInAggregates ?? { suppressed: true }).suppressed
                  ? (workload.checkInAggregates ?? { suppressionReason: 'Check-in aggregates are suppressed below three contributors.' }).suppressionReason ?? 'Check-in aggregates are suppressed below three contributors.'
                  : `${(workload.checkInAggregates ?? { contributorCount: 0 }).contributorCount} contributors · avg energy ${(workload.checkInAggregates ?? { averageEnergyLevel: null }).averageEnergyLevel === null ? '—' : formatNumber((workload.checkInAggregates ?? { averageEnergyLevel: null }).averageEnergyLevel as number, 2)}/5 · ${(workload.checkInAggregates ?? { checkinCount: 0 }).checkinCount} check-ins.`}
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-7" delay={0.05}>
          <Card className="h-full">
            <CardHeader
              title="Priority opportunity matches"
              subtitle="Explainable fit across skills and available capacity."
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/opportunities')}>
                  All {(opportunity.matchingInsights ?? { totalEligibleOpenMatches: 0 }).totalEligibleOpenMatches} matches
                  <ArrowRight size={11} />
                </Button>
              }
            />
            <CardBody className="space-y-2.5">
              {(opportunity.matchingInsights ?? { topMatches: [] }).topMatches.length === 0 ? (
                <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No eligible matches yet.</p>
              ) : (
                (opportunity.matchingInsights ?? { topMatches: [] }).topMatches.slice(0, 3).map((match) => (
                  <button
                    key={`${match.opportunityId}-${match.employeeId}`}
                    type="button"
                    className="group flex w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-raised)]/55 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:shadow-sm"
                    onClick={() => navigate('/opportunities')}
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                      <Target size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[0.76rem] font-extrabold text-[var(--ink)]">{match.opportunityTitle}</span>
                        <Badge tone="neutral">{match.opportunityType}</Badge>
                      </span>
                      <span className="mt-1 block truncate text-[9px] text-[var(--ink-muted)]">
                        {match.employeeName} · {match.departmentCode} · {match.suitabilityStatus}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="numeric block text-[1.05rem] font-extrabold text-[var(--ink)]">{formatNumber(match.matchScore, 1)}</span>
                      <span className="block text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">match</span>
                    </span>
                    <ArrowUpRight size={13} className="text-[var(--ink-faint)] transition-colors group-hover:text-[var(--accent)]" />
                  </button>
                ))
              )}
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-5" delay={0.09}>
          <Card className="h-full">
            <CardHeader
              title="Recognition pulse"
              subtitle={`${data.recognition?.approvedCount ?? 0} approved contributions.`}
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/recognition')}>
                  Feed
                  <ArrowRight size={11} />
                </Button>
              }
            />
            <CardBody>
              {recognitionSlots.length === 0 ? (
                <p className="py-6 text-center text-[0.72rem] text-[var(--ink-muted)]">No approved recognition yet.</p>
              ) : (
                <div className="timeline">
                  {recognitionSlots.map((recognition) => (
                    <div key={recognition.id} className="timeline-item">
                      <span className="timeline-dot" style={{ background: toneColor.teal }} />
                      <div className="flex items-start gap-2.5">
                        <Avatar name={recognition.recipientName} tone="teal" size="sm" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[0.72rem] font-bold text-[var(--ink)]">
                            {recognition.recipientName}
                            <span className="font-medium text-[var(--ink-muted)]"> · {recognition.departmentCode}</span>
                          </p>
                          <p className="mt-0.5 text-[0.72rem] font-semibold text-[var(--ink-soft)]">{recognition.title}</p>
                          <div className="mt-1 flex items-center gap-2 text-[8px] font-semibold text-[var(--ink-muted)]">
                            <Award size={9} />
                            {recognition.category.replace(/_/g, ' ')}
                            <span>·</span>
                            {relativeTime(recognition.createdAt)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between border-t border-[var(--line)] pt-3 text-[9px] text-[var(--ink-muted)]">
                <span>{contributionTotal} approved in total</span>
                <Badge tone="violet">
                  {formatNumber(data.recognition?.monthlyTrends?.[0]?.count ?? 0)} this month
                </Badge>
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-8" delay={0.05}>
          <Card className="h-full">
            <CardHeader
              title="Recent activity"
              subtitle="A safe, redacted summary of workforce and governance actions."
              action={<Badge tone="neutral">Audit-safe</Badge>}
            />
            <CardBody className="pt-0">
              {recentActivity.accessible && recentActivity.items.length > 0 ? (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Actor</th>
                        <th>Action</th>
                        <th>Target</th>
                        <th className="text-right">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentActivity.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="flex items-center gap-2">
                              <Avatar
                                name={item.actorName ?? item.actorEmail}
                                tone={item.actorRole === 'admin' ? 'indigo' : item.actorRole === 'manager' ? 'violet' : 'teal'}
                                size="xs"
                              />
                              <span className="font-semibold text-[var(--ink)]">
                                {item.actorName ?? item.actorEmail}
                              </span>
                            </div>
                          </td>
                          <td className="text-[var(--ink-muted)]">{item.action.replace(/_/g, ' ')}</td>
                          <td className="font-semibold text-[var(--ink-soft)]">{item.entityLabel}</td>
                          <td className="text-right text-[9px] text-[var(--ink-muted)]">{relativeTime(item.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  {recentActivity.accessible
                    ? 'No recent governance activity recorded yet.'
                    : 'Recent audit activity is visible to administrators only.'}
                </p>
              )}
              <div className="mt-3 flex items-center gap-2 text-[9px] text-[var(--ink-muted)]">
                <Sparkles size={10} />
                No raw change payloads, passwords, private notes or individual check-ins are exposed.
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-4" delay={0.09}>
          <Card className="h-full">
            <CardHeader
              title="Capability shape"
              subtitle="Current coverage against the department target."
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/skills')}>
                  Detail
                  <ArrowRight size={11} />
                </Button>
              }
            />
            <CardBody>
              {radarDepartments.length >= 3 ? (
                <RadarChart
                  axes={radarDepartments.map((department) => department.departmentCode)}
                  series={[
                    {
                      name: 'Current',
                      color: chartPalette.indigo,
                      values: radarDepartments.map((department) => department.avgCoveragePct),
                    },
                    {
                      name: 'Target met',
                      color: chartPalette.teal,
                      values: radarDepartments.map((department) => department.avgTargetMetCoveragePct),
                    },
                  ]}
                  size={260}
                />
              ) : (
                <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  Not enough departments with targets yet.
                </p>
              )}
              <div className="mt-1 flex flex-wrap justify-center gap-1.5">
                {capabilities.map((skill) => (
                  <Badge key={skill.skillId} tone="neutral">
                    {skill.skillName} · {formatNumber(skill.workforceCoveragePct, 1)}%
                  </Badge>
                ))}
              </div>
            </CardBody>
          </Card>
        </Reveal>
      </div>
    </div>
  );
}