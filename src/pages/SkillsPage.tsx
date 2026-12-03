import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Download,
  Network,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  chartPalette,
  DonutChart,
  RadarChart,
} from '../components/charts';
import { CountUp, Reveal } from '../components/motion';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  Modal,
  PageHeader,
  Progress,
  Tabs,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock, LoadingBlock } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import {
  apiErrorMessage,
  apiFieldErrors,
  downloadCsv,
  useApiResource,
} from '../lib/useApiResource';
import { formatNumber, titleCase } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import { api } from '../lib/api';
import type { EmployeeSkillTarget, SkillGapRow } from '../types/api';

type SeverityTab = 'all' | 'Critical' | 'High' | 'Medium';

const severityTone: Record<'Critical' | 'High' | 'Medium', 'rose' | 'amber' | 'indigo'> = {
  Critical: 'rose',
  High: 'amber',
  Medium: 'indigo',
};

function severityOf(gap: SkillGapRow): 'Critical' | 'High' | 'Medium' {
  if (gap.gapSeverityScore >= 55) return 'Critical';
  if (gap.gapSeverityScore >= 40) return 'High';
  return 'Medium';
}

const categoryColors = [
  chartPalette.indigo,
  chartPalette.violet,
  chartPalette.teal,
  chartPalette.amber,
  chartPalette.rose,
  chartPalette.sky,
];

export function SkillsPage({ navigate }: { navigate: (path: string) => void }) {
  const { user, pushToast } = useApp();
  const canViewAnalytics = user?.role === 'admin' || user?.role === 'manager';
  const isAdmin = user?.role === 'admin';

  const [severity, setSeverity] = useState<SeverityTab>('all');
  const [selectedGapKey, setSelectedGapKey] = useState<string | null>(null);
  const [employeeId, setEmployeeId] = useState<string>(
    user?.employeeId ? String(user.employeeId) : ''
  );
  const [skillFormOpen, setSkillFormOpen] = useState(false);
  const [newSkillOpen, setNewSkillOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState({ skillId: '', proficiencyLevel: '3', yearsExperience: '0' });
  const [skillDraft, setSkillDraft] = useState({ name: '', category: 'Engineering', description: '' });

  const analytics = useApiResource(() => api.skillsAnalytics(), [user?.role], {
    enabled: canViewAnalytics,
  });
  const skills = useApiResource(() => api.skills({ pageSize: 100 }), []);
  const employees = useApiResource(
    () => api.employees({ pageSize: 100, status: 'all' }),
    [user?.role]
  );

  const employeeOptions = employees.data?.items ?? [];
  const selectedEmployee = useMemo(
    () => employeeOptions.find((employee) => String(employee.id) === employeeId) ?? null,
    [employeeOptions, employeeId]
  );

  useEffect(() => {
    if (!employeeId && employeeOptions.length > 0) {
      setEmployeeId(String(employeeOptions[0].id));
    }
  }, [employeeId, employeeOptions]);

  const employeeSkills = useApiResource(
    () => api.employeeSkills(Number(employeeId)),
    [employeeId],
    { enabled: Boolean(employeeId) }
  );
  const employeeGaps = useApiResource(
    () => api.employeeSkillGaps(Number(employeeId)),
    [employeeId],
    { enabled: Boolean(employeeId) }
  );
  const targets = useApiResource(
    () => api.departmentSkillTargets(selectedEmployee!.departmentId),
    [selectedEmployee?.departmentId],
    { enabled: Boolean(selectedEmployee?.departmentId) && canViewAnalytics }
  );

  const gapRows = analytics.data?.largestSkillGaps ?? [];
  const gaps = severity === 'all' ? gapRows : gapRows.filter((gap) => severityOf(gap) === severity);
  const selectedGap = gaps.find((gap) => `${gap.departmentId}-${gap.skillId}` === selectedGapKey) ?? gaps[0];

  const personalSkills = employeeSkills.data?.items ?? [];
  const personalTargets: EmployeeSkillTarget[] =
    employeeGaps.data?.items ?? employeeGaps.data?.skills ?? employeeGaps.data?.departmentTargets ?? [];

  const categoryAssignments = useMemo(() => {
    const totals = new Map<string, number>();
    for (const skill of skills.data?.items ?? []) {
      totals.set(skill.category, (totals.get(skill.category) ?? 0) + skill.activeEmployeeCount);
    }
    return Array.from(totals.entries())
      .map(([name, value], index) => ({ name, value, color: categoryColors[index % categoryColors.length] }))
      .filter((slice) => slice.value > 0);
  }, [skills.data]);

  const totalAssignments = categoryAssignments.reduce((sum, slice) => sum + slice.value, 0);

  const exportReport = () => {
    downloadCsv('karyasetu-skills.csv', [
      ['Department', 'Skill', 'Category', 'Coverage %', 'Target coverage %', 'Severity'],
      ...gapRows.map((gap) => [
        gap.departmentName,
        gap.skillName,
        gap.category,
        gap.coveragePct,
        gap.targetCoveragePct,
        severityOf(gap),
      ]),
    ]);
    pushToast({ title: 'Skills report exported', description: 'Generated from live department targets.', tone: 'teal' });
  };

  const submitNewSkill = async () => {
    setSubmitting(true);
    setErrors({});
    try {
      await api.createSkill(skillDraft);
      setNewSkillOpen(false);
      setSkillDraft({ name: '', category: 'Engineering', description: '' });
      pushToast({ title: 'Skill created', description: `${skillDraft.name} is now in the catalog.`, tone: 'teal' });
      skills.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not create skill', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitAssign = async () => {
    if (!employeeId) return;
    setSubmitting(true);
    setErrors({});
    try {
      await api.assignEmployeeSkill(Number(employeeId), {
        skillId: Number(draft.skillId),
        proficiencyLevel: Number(draft.proficiencyLevel),
        yearsExperience: Number(draft.yearsExperience || 0),
      });
      setAddOpen(false);
      setDraft({ skillId: '', proficiencyLevel: '3', yearsExperience: '0' });
      pushToast({ title: 'Skill assigned', description: 'The employee skill profile was updated.', tone: 'teal' });
      employeeSkills.reload();
      employeeGaps.reload();
      analytics.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not assign skill', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const updateProficiency = async (skillId: number, proficiencyLevel: number) => {
    try {
      await api.updateEmployeeSkill(Number(employeeId), skillId, { proficiencyLevel });
      pushToast({ title: 'Proficiency updated', tone: 'teal' });
      employeeSkills.reload();
      employeeGaps.reload();
      analytics.reload();
    } catch (error) {
      pushToast({ title: 'Could not update skill', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  const removeSkill = async (skillId: number, skillName: string) => {
    try {
      await api.removeEmployeeSkill(Number(employeeId), skillId);
      pushToast({ title: 'Skill removed', description: `${skillName} was removed from the profile.`, tone: 'teal' });
      employeeSkills.reload();
      employeeGaps.reload();
      analytics.reload();
    } catch (error) {
      pushToast({ title: 'Could not remove skill', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  const summary = analytics.data?.summary;
  const overallCoverage = analytics.data
    ? analytics.data.departmentCoverage.length > 0
      ? analytics.data.departmentCoverage.reduce((sum, row) => sum + row.avgCoveragePct, 0) /
        analytics.data.departmentCoverage.length
      : 0
    : 0;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Capability intelligence"
        title="Skills intelligence"
        description="Live catalog, employee profiles and department targets. Coverage and gaps are computed by the backend from active employees only."
        actions={
          <>
            <Button variant="secondary" onClick={exportReport} disabled={!canViewAnalytics}>
              <Download size={13} />
              Export report
            </Button>
            {isAdmin ? (
              <Button variant="secondary" onClick={() => setNewSkillOpen(true)}>
                <Plus size={13} />
                Add catalog skill
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => navigate('/growth')}>
              <Target size={13} />
              Growth plans
            </Button>
          </>
        }
      />

      {canViewAnalytics && analytics.loading && !analytics.data ? (
        <CardsSkeleton />
      ) : canViewAnalytics && analytics.error && !analytics.data ? (
        <ErrorBlock error={analytics.error} onRetry={analytics.reload} compact />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            {
              label: 'Catalog skills',
              value: summary?.totalCatalogSkills ?? skills.data?.pagination.totalItems ?? 0,
              suffix: '',
              detail: `${new Set((skills.data?.items ?? []).map((skill) => skill.category)).size} categories`,
              icon: Network,
              color: chartPalette.indigo,
            },
            {
              label: 'Skill assignments',
              value: summary?.totalSkillAssignments ?? totalAssignments,
              suffix: '',
              detail: `Across ${summary?.activeWorkforceCount ?? employeeOptions.length} active employees`,
              icon: Users,
              color: chartPalette.violet,
            },
            {
              label: 'Average coverage',
              value: overallCoverage,
              suffix: '%',
              decimals: 1,
              detail: `${summary?.departmentsAnalyzed ?? 0} departments analysed`,
              icon: TrendingUp,
              color: chartPalette.teal,
            },
            {
              label: 'Development priorities',
              value: summary?.skillsRequiringDevelopmentCount ?? personalTargets.filter((target) => target.gap > 0).length,
              suffix: '',
              detail: canViewAnalytics ? 'Skills below department targets' : 'Gaps in your profile',
              icon: AlertTriangle,
              color: chartPalette.amber,
            },
          ].map((stat) => (
            <Card key={stat.label} className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                  <p className="mt-1.5 numeric text-[1.4rem] font-extrabold tracking-[-0.05em] text-[var(--ink)]">
                    <CountUp value={stat.value} suffix={stat.suffix} decimals={stat.decimals ?? 0} />
                  </p>
                  <p className="mt-1 text-[9px] text-[var(--ink-muted)]">{stat.detail}</p>
                </div>
                <span
                  className="grid h-8 w-8 place-items-center rounded-lg"
                  style={{ background: `${stat.color}18`, color: stat.color }}
                >
                  <stat.icon size={14} />
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-12">
        <Reveal className="xl:col-span-5">
          <Card className="h-full">
            <CardHeader
              title="Capability shape"
              subtitle="Department coverage against target-met coverage."
              action={<Badge tone="teal" dot>Live targets</Badge>}
            />
            <CardBody>
              {canViewAnalytics && (analytics.data?.departmentCoverage.length ?? 0) >= 3 ? (
                <RadarChart
                  axes={analytics.data!.departmentCoverage.slice(0, 6).map((row) => row.departmentCode)}
                  series={[
                    {
                      name: 'Coverage',
                      color: chartPalette.indigo,
                      values: analytics.data!.departmentCoverage.slice(0, 6).map((row) => row.avgCoveragePct),
                    },
                    {
                      name: 'Target met',
                      color: chartPalette.teal,
                      values: analytics.data!.departmentCoverage.slice(0, 6).map((row) => row.avgTargetMetCoveragePct),
                    },
                  ]}
                />
              ) : (
                <div className="py-12 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  Department coverage is available to managers and administrators.
                </div>
              )}
              <div className="mt-2 grid grid-cols-3 gap-2 border-t border-[var(--line)] pt-3">
                {(analytics.data?.skillsRequiringDevelopment.slice(0, 3) ?? []).map((skill) => (
                  <div key={skill.skillId} className="text-center">
                    <Badge tone="neutral">{skill.category}</Badge>
                    <p className="mt-1.5 truncate text-[9px] font-bold text-[var(--ink-soft)]">{skill.skillName}</p>
                  </div>
                ))}
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-7" delay={0.05}>
          <Card className="h-full">
            <CardHeader
              title="Skill-gap diagram"
              subtitle="Coverage against target coverage by department."
              action={
                <Tabs
                  ariaLabel="Filter skill gaps by severity"
                  value={severity}
                  onChange={setSeverity}
                  options={[
                    { value: 'all', label: 'All', count: gapRows.length },
                    { value: 'Critical', label: 'Critical' },
                    { value: 'High', label: 'High' },
                    { value: 'Medium', label: 'Medium' },
                  ]}
                />
              }
            />
            <CardBody>
              {!canViewAnalytics ? (
                <div className="py-12 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  Organisation-wide skill gaps are restricted to managers and administrators.
                </div>
              ) : gaps.length === 0 ? (
                <div className="py-12 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  No skill gaps match this filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {gaps.slice(0, 8).map((gap) => {
                    const key = `${gap.departmentId}-${gap.skillId}`;
                    const active = selectedGap && `${selectedGap.departmentId}-${selectedGap.skillId}` === key;
                    const severityLabel = severityOf(gap);
                    return (
                      <button
                        key={key}
                        type="button"
                        className={cn(
                          'w-full rounded-xl border p-2.5 text-left transition-colors',
                          active
                            ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)]/45'
                            : 'border-[var(--line)] hover:bg-[var(--surface-muted)]'
                        )}
                        onClick={() => setSelectedGapKey(key)}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate text-[0.74rem] font-bold text-[var(--ink)]">{gap.skillName}</span>
                            <Badge tone="neutral">{gap.departmentCode}</Badge>
                            <Badge tone={severityTone[severityLabel]}>{severityLabel}</Badge>
                          </div>
                          <div className="flex items-center gap-2 text-[9px] font-semibold text-[var(--ink-muted)]">
                            <span className="numeric">{formatNumber(gap.coveragePct, 1)}% / {gap.targetCoveragePct}%</span>
                            <span className="text-rose-500">−{formatNumber(gap.coverageGapPct, 1)} pts</span>
                          </div>
                        </div>
                        <div className="relative mt-2">
                          <Progress
                            value={gap.coveragePct}
                            tone={severityLabel === 'Critical' ? 'rose' : severityLabel === 'High' ? 'amber' : 'indigo'}
                          />
                          <span
                            className="absolute -top-1 h-2.5 w-0.5 rounded-full bg-[var(--ink)]"
                            style={{ left: `${Math.min(100, gap.targetCoveragePct)}%` }}
                            title={`Target ${gap.targetCoveragePct}%`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedGap ? (
                <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-muted)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">
                        {selectedGap.skillName} · {selectedGap.departmentName}
                      </p>
                      <p className="mt-0.5 text-[9px] text-[var(--ink-muted)]">
                        {selectedGap.category} · {selectedGap.employeesWithSkillCount} of {selectedGap.departmentWorkforceCount} people hold this skill · {selectedGap.employeesMeetingTargetCount} meet the target
                      </p>
                    </div>
                    <Button variant="soft" size="sm" onClick={() => navigate('/growth')}>
                      <Sparkles size={11} />
                      Create growth plan
                    </Button>
                  </div>
                </div>
              ) : null}
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-8" delay={0.06}>
          <Card className="h-full">
            <CardHeader
              title="Department coverage matrix"
              subtitle="Average coverage and target-met coverage by department."
              action={<Badge tone="neutral">{analytics.data?.departmentCoverage.length ?? 0} departments</Badge>}
            />
            <CardBody className="pt-0">
              {canViewAnalytics && analytics.data ? (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Department</th>
                        <th>Workforce</th>
                        <th>Coverage</th>
                        <th>Target met</th>
                        <th>Targets</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.data.departmentCoverage.map((row) => (
                        <tr key={row.departmentId}>
                          <td>
                            <span className="font-bold text-[var(--ink)]">{row.departmentName}</span>
                            <Badge tone="neutral" className="ml-2">{row.departmentCode}</Badge>
                          </td>
                          <td className="numeric">{row.activeWorkforceCount}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <Progress value={row.avgCoveragePct} className="w-20" label={`${row.departmentName} coverage`} />
                              <span className="numeric text-[10px] font-bold text-[var(--ink-soft)]">{formatNumber(row.avgCoveragePct, 1)}%</span>
                            </div>
                          </td>
                          <td className="numeric">{formatNumber(row.avgTargetMetCoveragePct, 1)}%</td>
                          <td>{row.targetsMetCount} / {row.targetsCount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-12 text-center text-[0.72rem] text-[var(--ink-muted)]">
                  Department coverage is available to managers and administrators.
                </div>
              )}
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-4" delay={0.1}>
          <Card className="h-full">
            <CardHeader title="Skills distribution" subtitle={`${formatNumber(totalAssignments)} active assignments by category.`} />
            <CardBody>
              {categoryAssignments.length === 0 ? (
                <p className="py-10 text-center text-[0.72rem] text-[var(--ink-muted)]">No skill assignments yet.</p>
              ) : (
                <DonutChart
                  centerLabel="assignments"
                  centerValue={formatNumber(totalAssignments)}
                  segments={categoryAssignments}
                  size={162}
                />
              )}
              <div className="mt-4 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5">
                <p className="flex items-center gap-1.5 text-[9px] font-bold text-[var(--ink-soft)]">
                  <TrendingUp size={10} className="text-emerald-500" />
                  {categoryAssignments.slice(0, 2).map((slice) => `${slice.name} ${slice.value}`).join(' · ') || 'No assignments recorded'}
                </p>
              </div>
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-12" delay={0.04}>
          <Card>
            <CardHeader
              title="Employee skill profiles"
              subtitle="Select an employee to review and update their skills. Writes are scoped by role."
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="select w-48"
                    value={employeeId}
                    onChange={(event) => setEmployeeId(event.target.value)}
                    aria-label="Select employee"
                  >
                    {employeeOptions.map((employee) => (
                      <option key={employee.id} value={employee.id}>
                        {employee.fullName} · {employee.departmentCode}
                      </option>
                    ))}
                  </select>
                  <Button variant="primary" size="sm" onClick={() => setAddOpen(true)} disabled={!employeeId}>
                    <Plus size={12} /> Add skill
                  </Button>
                </div>
              }
            />
            <CardBody>
              {!employeeId ? (
                <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No employee profile is available for your account.</p>
              ) : employeeSkills.loading && !employeeSkills.data ? (
                <LoadingBlock label="Loading employee skills…" />
              ) : employeeSkills.error ? (
                <ErrorBlock error={employeeSkills.error} onRetry={employeeSkills.reload} compact />
              ) : (
                <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
                  <div>
                    <div className="mb-3 flex items-center gap-2.5">
                      <Avatar name={selectedEmployee?.fullName ?? 'Employee'} tone="indigo" size="sm" />
                      <div>
                        <p className="text-[0.75rem] font-bold text-[var(--ink)]">{selectedEmployee?.fullName ?? 'Employee'}</p>
                        <p className="text-[9px] text-[var(--ink-muted)]">
                          {selectedEmployee?.designation} · {selectedEmployee?.departmentName}
                        </p>
                      </div>
                      <Badge tone="neutral" className="ml-auto">{personalSkills.length} skills</Badge>
                    </div>
                    {personalSkills.length === 0 ? (
                      <p className="py-6 text-center text-[0.72rem] text-[var(--ink-muted)]">No skills assigned yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {personalSkills.map((skill) => (
                          <div key={skill.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--line)] px-2.5 py-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[0.72rem] font-bold text-[var(--ink)]">{skill.skillName}</p>
                              <p className="text-[8px] text-[var(--ink-muted)]">
                                {skill.category} · {Number(skill.yearsExperience).toFixed(1)} yrs
                              </p>
                            </div>
                            <select
                              className="select w-20 py-1 text-[10px]"
                              value={skill.proficiencyLevel}
                              onChange={(event) => void updateProficiency(skill.skillId, Number(event.target.value))}
                              aria-label={`Proficiency for ${skill.skillName}`}
                            >
                              {[1, 2, 3, 4, 5].map((level) => (
                                <option key={level} value={level}>{level} / 5</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="rounded p-1.5 text-[var(--ink-faint)] hover:text-rose-500"
                              onClick={() => void removeSkill(skill.skillId, skill.skillName)}
                              aria-label={`Remove ${skill.skillName}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="mb-2 text-[0.72rem] font-extrabold text-[var(--ink)]">Department targets & gaps</p>
                    {employeeGaps.loading && !employeeGaps.data ? (
                      <LoadingBlock label="Loading gaps…" />
                    ) : personalTargets.length === 0 ? (
                      <p className="text-[9px] text-[var(--ink-muted)]">No department targets are configured for this profile.</p>
                    ) : (
                      <div className="space-y-2">
                        {personalTargets.slice(0, 6).map((target) => (
                          <div key={target.skillId} className="rounded-lg border border-[var(--line)] px-2.5 py-2">
                            <div className="flex items-center justify-between gap-2 text-[9px]">
                              <span className="font-bold text-[var(--ink-soft)]">{target.skillName}</span>
                              <span className={target.gap > 0 ? 'font-bold text-rose-500' : 'font-bold text-teal-600'}>
                                {target.gap > 0 ? `gap ${target.gap}` : 'target met'}
                              </span>
                            </div>
                            <div className="mt-1.5 flex items-center gap-2">
                              <Progress value={(target.currentProficiency / 5) * 100} tone={target.gap > 0 ? 'amber' : 'teal'} />
                              <span className="numeric shrink-0 text-[8px] font-bold text-[var(--ink-muted)]">
                                {target.currentProficiency}/{target.targetProficiency}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {canViewAnalytics && targets.data ? (
                      <div className="mt-4 border-t border-[var(--line)] pt-3">
                        <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                          {selectedEmployee?.departmentCode} department targets
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {targets.data.items.slice(0, 5).map((target) => (
                            <span key={target.skillId} className="chip text-[8px]">
                              {target.skillName} {target.targetCoveragePct}%
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </Reveal>

        <Reveal className="xl:col-span-12" delay={0.04}>
          <Card>
            <CardHeader
              title="Most established skills"
              subtitle="Coverage, holders and average proficiency across the active workforce."
              action={
                <Button variant="ghost" size="sm" onClick={() => navigate('/opportunities')}>
                  Match to opportunities
                  <ArrowUpRight size={11} />
                </Button>
              }
            />
            <CardBody className="pt-0">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Skill</th>
                      <th>Category</th>
                      <th>Holders</th>
                      <th>Coverage</th>
                      <th>Avg. proficiency</th>
                      <th className="text-right">Signal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics.data?.skillDistribution ?? []).slice(0, 10).map((skill) => (
                      <tr key={skill.skillId}>
                        <td className="font-bold text-[var(--ink)]">{skill.skillName}</td>
                        <td>{skill.category}</td>
                        <td className="numeric">{skill.employeeCount}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Progress value={skill.workforceCoveragePct} className="w-20" label={`${skill.skillName} coverage`} />
                            <span className="numeric text-[10px] font-bold text-[var(--ink-soft)]">{formatNumber(skill.workforceCoveragePct, 1)}%</span>
                          </div>
                        </td>
                        <td className="numeric">{skill.averageProficiency.toFixed(1)} / 5</td>
                        <td className="text-right">
                          <Badge tone={skill.workforceCoveragePct >= 30 ? 'teal' : skill.workforceCoveragePct >= 15 ? 'indigo' : 'amber'}>
                            {skill.workforceCoveragePct >= 30 ? 'Established' : skill.workforceCoveragePct >= 15 ? 'Growing' : 'Focus'}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                    {!canViewAnalytics ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-[9px] text-[var(--ink-muted)]">
                          Organisation-wide skill coverage is visible to managers and administrators.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[9px] text-[var(--ink-muted)]">
                <Badge tone="teal" dot>Live data</Badge>
                <span>Archived employees are excluded from every coverage and proficiency calculation.</span>
              </div>
            </CardBody>
          </Card>
        </Reveal>
      </div>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add employee skill"
        description="Assigns a catalog skill with a proficiency level validated by the backend."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void submitAssign()} disabled={submitting || !draft.skillId}>
              <Plus size={13} />
              {submitting ? 'Assigning…' : 'Assign skill'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Catalog skill" hint={errors.skillId}>
            <select
              className="select"
              value={draft.skillId}
              onChange={(event) => setDraft((current) => ({ ...current, skillId: event.target.value }))}
            >
              <option value="">Select a skill…</option>
              {(skills.data?.items ?? []).map((skill) => (
                <option key={skill.id} value={skill.id}>{skill.name} · {skill.category}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Proficiency" hint={errors.proficiencyLevel}>
              <select
                className="select"
                value={draft.proficiencyLevel}
                onChange={(event) => setDraft((current) => ({ ...current, proficiencyLevel: event.target.value }))}
              >
                {[1, 2, 3, 4, 5].map((level) => (
                  <option key={level} value={level}>{level} / 5</option>
                ))}
              </select>
            </Field>
            <Field label="Years of experience" hint={errors.yearsExperience}>
              <input
                className="input"
                type="number"
                min={0}
                max={60}
                step={0.5}
                value={draft.yearsExperience}
                onChange={(event) => setDraft((current) => ({ ...current, yearsExperience: event.target.value }))}
              />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal
        open={newSkillOpen}
        onClose={() => setNewSkillOpen(false)}
        title="Add catalog skill"
        description="Catalog skills become available for department targets and employee profiles."
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewSkillOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void submitNewSkill()} disabled={submitting || skillDraft.name.trim().length < 2}>
              <Plus size={13} />
              {submitting ? 'Creating…' : 'Create skill'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Skill name" hint={errors.name}>
            <input
              className="input"
              value={skillDraft.name}
              onChange={(event) => setSkillDraft((current) => ({ ...current, name: event.target.value }))}
              placeholder="e.g. Event-driven architecture"
            />
          </Field>
          <Field label="Category" hint={errors.category}>
            <select
              className="select"
              value={skillDraft.category}
              onChange={(event) => setSkillDraft((current) => ({ ...current, category: event.target.value }))}
            >
              {['Engineering', 'Product', 'Design', 'Data', 'Leadership', 'Operations'].map((category) => (
                <option key={category} value={category}>{titleCase(category)}</option>
              ))}
            </select>
          </Field>
          <Field label="Description (optional)" hint={errors.description}>
            <textarea
              className="textarea min-h-20"
              value={skillDraft.description}
              maxLength={500}
              onChange={(event) => setSkillDraft((current) => ({ ...current, description: event.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <div className="hidden">
        <Button onClick={() => setSkillFormOpen(false)}>Close</Button>
        <span>{skillFormOpen ? 'open' : ''}</span>
      </div>
    </div>
  );
}
