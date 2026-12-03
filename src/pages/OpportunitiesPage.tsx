import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Compass,
  Plus,
  SearchX,
  Sparkles,
  Target,
  Users,
  Wand2,
} from 'lucide-react';
import { DonutChart, Gauge, HorizontalBars, chartPalette } from '../components/charts';
import { Reveal } from '../components/motion';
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
  SearchInput,
  Select,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock, LoadingBlock } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import { api } from '../lib/api';
import {
  apiErrorMessage,
  apiFieldErrors,
  localDateString,
  useApiResource,
} from '../lib/useApiResource';
import { formatDate, formatNumber, titleCase } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import type { OpportunityMatch, OpportunityType } from '../types/api';

type TypeFilter = 'all' | OpportunityType;

const typeTone: Record<OpportunityType, 'indigo' | 'violet' | 'teal'> = {
  role: 'indigo',
  project: 'violet',
  mentorship: 'teal',
};

const typeColor: Record<OpportunityType, string> = {
  role: chartPalette.indigo,
  project: chartPalette.violet,
  mentorship: chartPalette.teal,
};

export function OpportunitiesPage() {
  const { user, pushToast } = useApp();
  const isManager = user?.role === 'admin' || user?.role === 'manager';

  const [type, setType] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<OpportunityMatch | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [convertOpen, setConvertOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState({
    title: '',
    opportunityType: 'project' as OpportunityType,
    departmentId: '',
    description: '',
    weeklyHoursRequired: '8',
    startDate: localDateString(new Date()),
  });
  const [convertDraft, setConvertDraft] = useState({ skillId: '', title: '', description: '' });

  const opportunities = useApiResource(
    () =>
      api.opportunities({
        pageSize: 50,
        search: search.trim() || undefined,
        opportunityType: type === 'all' ? undefined : type,
      }),
    [type]
  );
  const matches = useApiResource(
    () =>
      api.matches({
        opportunityId: selectedId ?? undefined,
        pageSize: 6,
      }),
    [selectedId],
    { enabled: selectedId !== null }
  );
  const departments = useApiResource(() => api.departments(), [], { enabled: createOpen || isManager });

  const rows = opportunities.data?.items ?? [];
  const matchRows = matches.data?.items ?? [];
  const departmentOptions = departments.data?.items ?? [];

  useEffect(() => {
    if (!selectedId && rows.length > 0) {
      setSelectedId(rows[0].id);
    }
  }, [rows, selectedId]);

  useEffect(() => {
    setSelectedMatch(matchRows[0] ?? null);
  }, [matchRows]);

  const selected = rows.find((row) => row.id === selectedId) ?? rows[0] ?? null;

  const stats = useMemo(() => {
    const open = rows.filter((row) => row.status === 'open');
    const filled = rows.filter((row) => row.status === 'filled');
    const byType = { role: 0, project: 0, mentorship: 0 } as Record<OpportunityType, number>;
    for (const row of open) byType[row.opportunityType] += 1;
    return { open: open.length, filled: filled.length, total: rows.length, byType };
  }, [rows]);

  const averageScore = matchRows.length
    ? Math.round(matchRows.reduce((sum, match) => sum + match.matchScore, 0) / matchRows.length)
    : 0;

  const activeMatch = selectedMatch ?? matchRows[0] ?? null;

  useEffect(() => {
    if (!activeMatch || activeMatch.employeeSkillGaps.length === 0) {
      setConvertDraft((current) => ({ ...current, skillId: '' }));
      return;
    }
    setConvertDraft((current) => ({
      ...current,
      skillId: current.skillId || String(activeMatch.employeeSkillGaps[0].skillId),
      title: current.title || `Close ${activeMatch.employeeSkillGaps[0].skillName} gap for ${activeMatch.employee.fullName}`,
    }));
  }, [activeMatch]);

  const createOpportunity = async () => {
    if (!draft.departmentId) {
      setErrors({ departmentId: 'Select a department.' });
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      const created = await api.createOpportunity({
        title: draft.title,
        opportunityType: draft.opportunityType,
        departmentId: Number(draft.departmentId),
        description: draft.description,
        weeklyHoursRequired: Number(draft.weeklyHoursRequired),
        startDate: draft.startDate || null,
      });
      setCreateOpen(false);
      setDraft((current) => ({ ...current, title: '', description: '' }));
      pushToast({ title: 'Opportunity posted', description: created.opportunity.title, tone: 'teal' });
      opportunities.reload();
      setSelectedId(created.opportunity.id);
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not post opportunity', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const convertGap = async () => {
    if (!selected || !activeMatch) return;
    setSubmitting(true);
    setErrors({});
    try {
      await api.convertGapToGoal(selected.id, {
        employeeId: activeMatch.employee.id,
        skillId: Number(convertDraft.skillId),
        title: convertDraft.title,
        description: convertDraft.description || undefined,
      });
      setConvertOpen(false);
      setConvertDraft((current) => ({ ...current, description: '' }));
      pushToast({
        title: 'Growth goal created',
        description: `${activeMatch.employee.fullName} has a new development goal from this opportunity.`,
        tone: 'teal',
      });
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not create goal', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Internal mobility"
        title="Opportunity matcher"
        description="Live matches between people, projects and roles—grounded in skills, capacity and growth intent rather than opaque scores."
        actions={
          <>
            <Badge tone="teal" dot>Live data</Badge>
            {isManager ? (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                Post opportunity
              </Button>
            ) : null}
          </>
        }
      />

      {opportunities.loading && !opportunities.data ? (
        <CardsSkeleton />
      ) : opportunities.error && !opportunities.data ? (
        <ErrorBlock error={opportunities.error} onRetry={opportunities.reload} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Open opportunities', value: String(stats.open), detail: `${stats.total} total · ${stats.filled} filled`, icon: Briefcase },
              { label: 'Matches in view', value: String(matches.data?.pagination.totalItems ?? 0), detail: selected ? `For ${selected.title}` : 'Select an opportunity', icon: Wand2 },
              { label: 'Average match score', value: String(averageScore), detail: 'Skills · interests · workload', icon: Target },
              { label: 'Open by type', value: `${stats.byType.role}/${stats.byType.project}/${stats.byType.mentorship}`, detail: 'Role · project · mentorship', icon: Users },
            ].map((stat) => (
              <Card key={stat.label} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                    <p className="mt-1.5 numeric text-[1.35rem] font-extrabold tracking-[-0.05em] text-[var(--ink)]">{stat.value}</p>
                    <p className="mt-1 text-[9px] text-[var(--ink-muted)]">{stat.detail}</p>
                  </div>
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                    <stat.icon size={14} />
                  </span>
                </div>
              </Card>
            ))}
          </div>

          <Card>
            <CardBody className="py-4">
              <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
                <div className="min-w-0 flex-1 xl:max-w-sm">
                  <SearchInput
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') opportunities.reload();
                    }}
                    placeholder="Search opportunities or skills…"
                    aria-label="Search opportunities"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['all', 'role', 'project', 'mentorship'] as TypeFilter[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className={cn('chip', type === option && 'is-active')}
                      onClick={() => setType(option)}
                    >
                      {option === 'all' ? 'All types' : titleCase(option)}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2 xl:ml-auto text-[9px] font-semibold text-[var(--ink-muted)]">
                  <Compass size={12} />
                  {opportunities.data?.pagination.totalItems ?? 0} live opportunities
                </div>
              </div>
            </CardBody>
          </Card>

          <div className="grid gap-4 xl:grid-cols-12">
            <Reveal className="xl:col-span-7">
              <Card className="h-full">
                <CardHeader title="Opportunity portfolio" subtitle="Select an opportunity to load its live match list." action={<Badge tone="violet">Live API</Badge>} />
                <CardBody className="space-y-2.5">
                  {rows.length === 0 ? (
                    <div className="py-12 text-center">
                      <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                        <SearchX size={19} />
                      </span>
                      <p className="mt-3 text-[0.8rem] font-bold text-[var(--ink)]">No opportunities found</p>
                      <p className="mt-1 text-[0.7rem] text-[var(--ink-muted)]">Try a broader search or a different opportunity type.</p>
                    </div>
                  ) : (
                    rows.map((opportunity) => (
                      <button
                        key={opportunity.id}
                        type="button"
                        className={cn(
                          'w-full rounded-xl border p-3 text-left transition-all',
                          selected?.id === opportunity.id
                            ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)]/45 shadow-sm'
                            : 'border-[var(--line)] bg-[var(--surface-raised)]/40 hover:-translate-y-0.5 hover:border-[var(--line-strong)]'
                        )}
                        onClick={() => setSelectedId(opportunity.id)}
                      >
                        <div className="flex items-start gap-3">
                          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--ink-soft)]">
                            {opportunity.opportunityType === 'role' ? <Briefcase size={16} /> : opportunity.opportunityType === 'project' ? <Target size={16} /> : <Sparkles size={16} />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-[0.76rem] font-extrabold text-[var(--ink)]">{opportunity.title}</span>
                              <Badge tone={typeTone[opportunity.opportunityType]}>{titleCase(opportunity.opportunityType)}</Badge>
                              <Badge tone={opportunity.status === 'open' ? 'teal' : 'neutral'}>{titleCase(opportunity.status)}</Badge>
                            </div>
                            <p className="mt-0.5 text-[9px] text-[var(--ink-muted)]">
                              {opportunity.departmentName} · {opportunity.weeklyHoursRequired}h/week
                              {opportunity.startDate ? ` · starts ${formatDate(opportunity.startDate)}` : ''}
                            </p>
                            <p className="mt-1.5 line-clamp-2 text-[9px] leading-relaxed text-[var(--ink-muted)]">{opportunity.description}</p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {opportunity.skills.slice(0, 3).map((skill) => (
                                <span key={skill.id} className="chip text-[8px]">{skill.skillName} · {skill.minProficiency}</span>
                              ))}
                              {opportunity.skills.length > 3 ? <Badge tone="neutral">+{opportunity.skills.length - 3}</Badge> : null}
                            </div>
                          </div>
                          <ArrowUpRight size={12} className="mt-1 shrink-0 text-[var(--ink-faint)]" />
                        </div>
                      </button>
                    ))
                  )}
                </CardBody>
              </Card>
            </Reveal>

            <Reveal className="xl:col-span-5" delay={0.06}>
              <Card className="h-full">
                <CardHeader
                  title="Match detail"
                  subtitle={activeMatch ? `${activeMatch.employee.fullName} · ${activeMatch.employee.departmentCode}` : selected?.departmentName ?? 'Select an opportunity'}
                  action={activeMatch ? <Badge tone="indigo">{activeMatch.employee.employeeCode}</Badge> : null}
                />
                <CardBody>
                  {matches.loading && !matches.data ? (
                    <LoadingBlock label="Scoring open opportunities…" />
                  ) : matches.error ? (
                    <ErrorBlock error={matches.error} onRetry={matches.reload} compact />
                  ) : !activeMatch ? (
                    <p className="py-10 text-center text-[0.72rem] text-[var(--ink-muted)]">No eligible matches for this opportunity yet.</p>
                  ) : (
                    <>
                      <div className="flex flex-col items-center gap-1">
                        <Gauge
                          value={activeMatch.matchScore}
                          label="match score"
                          detail={activeMatch.explanation}
                          tone={chartPalette.indigo}
                          size={164}
                        />
                      </div>
                      <div className="mt-3">
                        <HorizontalBars
                          suffix=""
                          items={[
                            { label: 'Skills fit', value: activeMatch.dimensionBreakdown.skills.score ?? 0, color: chartPalette.indigo },
                            { label: 'Interests fit', value: activeMatch.dimensionBreakdown.interests.score ?? 0, color: chartPalette.violet },
                            { label: 'Workload fit', value: activeMatch.dimensionBreakdown.workloadSuitability.score ?? 0, color: chartPalette.teal },
                          ]}
                        />
                      </div>
                      <div className="mt-4 space-y-3">
                        <div>
                          <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">Matched skills</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {activeMatch.matchedSkills.length > 0
                              ? activeMatch.matchedSkills.map((skill) => (
                                  <span key={skill.skillId} className="chip text-[8px]">{skill.skillName} {skill.employeeProficiency}/{skill.minProficiency}</span>
                                ))
                              : <Badge tone="neutral">None</Badge>}
                          </div>
                        </div>
                        <div>
                          <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">Skill gaps</p>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {activeMatch.missingSkills.length > 0
                              ? activeMatch.missingSkills.map((skill) => <Badge key={skill.skillId} tone="rose">{skill.skillName}</Badge>)
                              : <Badge tone="teal">None identified</Badge>}
                            {activeMatch.belowRequiredSkills.map((skill) => (
                              <Badge key={`below-${skill.skillId}`} tone="amber">
                                {skill.skillName} {skill.employeeProficiency}→{skill.minProficiency}
                              </Badge>
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-[9px]">
                          <span className="text-[var(--ink-muted)]">Projected utilization</span>
                          <span className="font-bold text-[var(--ink-soft)]">
                            {Math.round(activeMatch.workloadSuitability.projectedUtilizationPct)}% · {titleCase(activeMatch.workloadSuitability.status)}
                          </span>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={activeMatch.employeeSkillGaps.length === 0}
                          onClick={() => setConvertOpen(true)}
                        >
                          <Sparkles size={11} />
                          Convert gap to goal
                        </Button>
                        {matchRows.length > 1 ? (
                          <Select
                            aria-label="Switch matched candidate"
                            className="w-40"
                            value={activeMatch.employee.id}
                            onChange={(event) => {
                              const next = matchRows.find((row) => row.employee.id === Number(event.target.value));
                              if (next) setSelectedMatch(next);
                            }}
                          >
                            {matchRows.map((row) => (
                              <option key={row.employee.id} value={row.employee.id}>{row.employee.fullName}</option>
                            ))}
                          </Select>
                        ) : null}
                      </div>
                    </>
                  )}
                </CardBody>
              </Card>
            </Reveal>

            <Reveal className="xl:col-span-4" delay={0.04}>
              <Card className="h-full">
                <CardHeader title="Opportunity mix" subtitle={`${stats.open} open across ${stats.total} opportunities.`} />
                <CardBody>
                  <DonutChart
                    centerLabel="open"
                    centerValue={String(stats.open)}
                    segments={[
                      { name: 'Role', value: stats.byType.role, color: typeColor.role },
                      { name: 'Project', value: stats.byType.project, color: typeColor.project },
                      { name: 'Mentorship', value: stats.byType.mentorship, color: typeColor.mentorship },
                    ]}
                    size={158}
                  />
                  <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-[9px]">
                    <span className="text-[var(--ink-muted)]">Filled</span>
                    <span className="font-bold text-[var(--ink-soft)]">{stats.filled} of {stats.total}</span>
                  </div>
                </CardBody>
              </Card>
            </Reveal>

            <Reveal className="xl:col-span-4" delay={0.08}>
              <Card className="h-full">
                <CardHeader title="Top candidates" subtitle={selected ? `Scored for ${selected.title}.` : 'Select an opportunity.'} action={<Users size={14} className="text-[var(--ink-muted)]" />} />
                <CardBody className="space-y-2.5">
                  {matchRows.length === 0 ? (
                    <p className="text-[9px] text-[var(--ink-muted)]">No eligible candidates for this opportunity.</p>
                  ) : (
                    matchRows.map((match) => (
                      <button
                        key={match.employee.id}
                        type="button"
                        className={cn(
                          'flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition-colors',
                          activeMatch?.employee.id === match.employee.id
                            ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)]/40'
                            : 'border-transparent hover:bg-[var(--surface-muted)]'
                        )}
                        onClick={() => setSelectedMatch(match)}
                      >
                        <Avatar name={match.employee.fullName} tone="indigo" size="sm" status={match.employee.employmentStatus} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.72rem] font-bold text-[var(--ink)]">{match.employee.fullName}</p>
                          <p className="truncate text-[9px] text-[var(--ink-muted)]">{match.employee.designation}</p>
                        </div>
                        <Badge tone={match.matchScore >= 70 ? 'teal' : match.matchScore >= 45 ? 'amber' : 'rose'}>
                          {formatNumber(match.matchScore)}
                        </Badge>
                      </button>
                    ))
                  )}
                </CardBody>
              </Card>
            </Reveal>

            <Reveal className="xl:col-span-4" delay={0.12}>
              <Card className="h-full border-[var(--accent)]/20 bg-[var(--accent-soft)]/25">
                <CardHeader title="Why this match?" subtitle="Every score is explainable." action={<Wand2 size={14} className="text-[var(--accent)]" />} />
                <CardBody className="space-y-3">
                  <p className="text-[0.75rem] leading-relaxed text-[var(--ink-soft)]">
                    {activeMatch?.explanation ?? 'Matches are generated from skill requirements, current capacity and growth intent. Missing skills become explicit gaps rather than hidden penalties.'}
                  </p>
                  {activeMatch?.recommendations.length ? (
                    <ul className="space-y-1.5">
                      {activeMatch.recommendations.map((item) => (
                        <li key={item} className="flex gap-1.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                          <CheckCircle2 size={10} className="mt-0.5 shrink-0 text-teal-500" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {activeMatch ? (
                    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] p-2.5 text-[9px] text-[var(--ink-muted)]">
                      Capacity: {formatNumber(activeMatch.workloadSuitability.availableCapacityHours)}h free of {formatNumber(activeMatch.workloadSuitability.weeklyCapacityHours)}h · opportunity needs {formatNumber(activeMatch.workloadSuitability.opportunityWeeklyHoursRequired)}h.
                    </div>
                  ) : null}
                </CardBody>
              </Card>
            </Reveal>
          </div>
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Post an opportunity"
        description="Persisted through POST /api/opportunities (admin and manager roles only)."
        maxWidth="38rem"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void createOpportunity()}
              disabled={submitting || draft.title.trim().length < 3 || draft.description.trim().length < 10}
            >
              <Plus size={13} />
              {submitting ? 'Posting…' : 'Post opportunity'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Opportunity title" hint={errors.title}>
            <input
              className="input"
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="e.g. Reliability guild lead"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" hint={errors.opportunityType}>
              <Select
                value={draft.opportunityType}
                onChange={(event) => setDraft((current) => ({ ...current, opportunityType: event.target.value as OpportunityType }))}
              >
                <option value="project">Project</option>
                <option value="role">Role</option>
                <option value="mentorship">Mentorship</option>
              </Select>
            </Field>
            <Field label="Department" hint={errors.departmentId}>
              <Select
                value={draft.departmentId}
                onChange={(event) => setDraft((current) => ({ ...current, departmentId: event.target.value }))}
              >
                <option value="">Select a department…</option>
                {departmentOptions.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Weekly hours" hint={errors.weeklyHoursRequired ?? 'Backend validates 1–60 hours.'}>
              <input
                className="input"
                type="number"
                min={1}
                max={60}
                value={draft.weeklyHoursRequired}
                onChange={(event) => setDraft((current) => ({ ...current, weeklyHoursRequired: event.target.value }))}
              />
            </Field>
            <Field label="Start date" hint={errors.startDate}>
              <input
                className="input"
                type="date"
                value={draft.startDate}
                onChange={(event) => setDraft((current) => ({ ...current, startDate: event.target.value }))}
              />
            </Field>
          </div>
          <Field label="Description" hint={errors.description ?? 'At least 10 characters.'}>
            <textarea
              className="textarea min-h-24"
              maxLength={2000}
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              placeholder="What is the work, and what does success look like?"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={convertOpen}
        onClose={() => setConvertOpen(false)}
        title="Convert a skill gap to a growth goal"
        description="Creates a goal for the matched employee through POST /api/opportunities/:id/growth-goals."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConvertOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void convertGap()}
              disabled={submitting || !convertDraft.skillId || convertDraft.title.trim().length < 3}
            >
              <Sparkles size={12} />
              {submitting ? 'Creating…' : 'Create goal'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Skill gap" hint={errors.skillId}>
            <Select
              value={convertDraft.skillId}
              onChange={(event) => {
                const skill = activeMatch?.employeeSkillGaps.find((gap) => gap.skillId === Number(event.target.value));
                setConvertDraft((current) => ({
                  ...current,
                  skillId: event.target.value,
                  title: skill && activeMatch ? `Close ${skill.skillName} gap for ${activeMatch.employee.fullName}` : current.title,
                }));
              }}
            >
              {(activeMatch?.employeeSkillGaps ?? []).map((gap) => (
                <option key={gap.skillId} value={gap.skillId}>
                  {gap.skillName} · {gap.currentProficiency}→{gap.targetProficiency}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Goal title" hint={errors.title}>
            <input
              className="input"
              value={convertDraft.title}
              onChange={(event) => setConvertDraft((current) => ({ ...current, title: event.target.value }))}
            />
          </Field>
          <Field label="Description (optional)" hint={errors.description}>
            <textarea
              className="textarea min-h-20"
              maxLength={1000}
              value={convertDraft.description}
              onChange={(event) => setConvertDraft((current) => ({ ...current, description: event.target.value }))}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
