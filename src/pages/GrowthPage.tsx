import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  CircleDashed,
  Clock,
  Flag,
  Plus,
  Target,
  TrendingUp,
} from 'lucide-react';
import { chartPalette, Gauge, StackedBar } from '../components/charts';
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
  Progress,
  Tabs,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import { api } from '../lib/api';
import {
  apiErrorMessage,
  apiFieldErrors,
  localDateString,
  useApiResource,
} from '../lib/useApiResource';
import { formatDate, relativeTime } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import type { Goal, GoalStatus } from '../types/api';

type GoalTab = 'all' | 'in_progress' | 'overdue' | 'completed';

const statusTone: Record<GoalStatus, 'indigo' | 'teal' | 'amber' | 'neutral'> = {
  not_started: 'neutral',
  in_progress: 'indigo',
  completed: 'teal',
  paused: 'amber',
};

function isOverdue(goal: Goal): boolean {
  return goal.status !== 'completed' && Boolean(goal.dueDate) && new Date(`${goal.dueDate}T23:59:59`) < new Date();
}

export function GrowthPage() {
  const { user, pushToast } = useApp();
  const isAdmin = user?.role === 'admin';
  const canChooseEmployee = isAdmin || user?.role === 'manager';

  const [tab, setTab] = useState<GoalTab>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [milestoneOpen, setMilestoneOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState({
    employeeId: user?.employeeId ? String(user.employeeId) : '',
    title: '',
    description: '',
    dueDate: localDateString(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)),
    targetSkillId: '',
  });
  const [milestoneDraft, setMilestoneDraft] = useState({ title: '', notes: '' });

  const goals = useApiResource(() => api.goals({ pageSize: 100 }), [user?.role]);
  const skills = useApiResource(() => api.skills({ pageSize: 100 }), [], { enabled: createOpen });
  const employees = useApiResource(
    () => api.employees({ pageSize: 100, status: 'all' }),
    [user?.role],
    { enabled: canChooseEmployee }
  );

  const rows = goals.data?.items ?? [];
  const employeeOptions = employees.data?.items ?? [];

  useEffect(() => {
    if (canChooseEmployee && !draft.employeeId && employeeOptions.length > 0) {
      setDraft((current) => ({ ...current, employeeId: String(employeeOptions[0].id) }));
    }
  }, [canChooseEmployee, draft.employeeId, employeeOptions]);

  useEffect(() => {
    if (!selectedId && rows.length > 0) {
      setSelectedId(rows[0].id);
    }
  }, [rows, selectedId]);

  const filtered = useMemo(() => {
    if (tab === 'all') return rows;
    if (tab === 'overdue') return rows.filter(isOverdue);
    return rows.filter((goal) => goal.status === tab);
  }, [rows, tab]);

  const selected = rows.find((goal) => goal.id === selectedId) ?? filtered[0] ?? null;

  const completedGoals = rows.filter((goal) => goal.status === 'completed').length;
  const activeGoals = rows.filter((goal) => goal.status === 'in_progress' || goal.status === 'not_started').length;
  const pausedGoals = rows.filter((goal) => goal.status === 'paused').length;
  const overdueGoals = rows.filter(isOverdue).length;
  const averageProgress = rows.length
    ? Math.round(rows.reduce((sum, goal) => sum + goal.progressPct, 0) / rows.length)
    : 0;
  const totalMilestones = rows.reduce((sum, goal) => sum + (goal.milestones?.length ?? 0), 0);
  const completedMilestones = rows.reduce(
    (sum, goal) => sum + (goal.milestones?.filter((milestone) => milestone.isCompleted).length ?? 0),
    0
  );

  const createGoal = async () => {
    setSubmitting(true);
    setErrors({});
    try {
      await api.createGoal({
        employeeId: Number(draft.employeeId),
        title: draft.title,
        description: draft.description,
        dueDate: draft.dueDate || null,
        targetSkillId: draft.targetSkillId ? Number(draft.targetSkillId) : null,
      });
      setCreateOpen(false);
      setDraft({
        employeeId: draft.employeeId,
        title: '',
        description: '',
        dueDate: localDateString(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)),
        targetSkillId: '',
      });
      pushToast({ title: 'Growth goal created', description: 'The goal is now part of the live portfolio.', tone: 'teal' });
      goals.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not create goal', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const changeStatus = async (status: GoalStatus) => {
    if (!selected) return;
    try {
      await api.updateGoal(selected.id, { status });
      pushToast({ title: 'Goal status updated', description: `Now ${status.replace(/_/g, ' ')}.`, tone: 'teal' });
      goals.reload();
    } catch (error) {
      pushToast({ title: 'Could not update status', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  const toggleMilestone = async (goalId: number, milestoneId: number, isCompleted: boolean) => {
    try {
      await api.updateMilestone(goalId, milestoneId, { isCompleted });
      goals.reload();
    } catch (error) {
      pushToast({ title: 'Could not update milestone', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  const addMilestone = async () => {
    if (!selected) return;
    setSubmitting(true);
    setErrors({});
    try {
      await api.createMilestone(selected.id, {
        title: milestoneDraft.title,
        notes: milestoneDraft.notes,
        sortOrder: (selected.milestones?.length ?? 0) + 1,
      });
      setMilestoneOpen(false);
      setMilestoneDraft({ title: '', notes: '' });
      pushToast({ title: 'Milestone added', tone: 'teal' });
      goals.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not add milestone', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Talent growth"
        title="Growth plans"
        description="Live development goals, milestone progress and status transitions. Archived employees and their plans are excluded."
        actions={
          <>
            <Badge tone="teal" dot>Live data</Badge>
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <Plus size={14} />
              New goal
            </Button>
          </>
        }
      />

      {goals.loading && !goals.data ? (
        <CardsSkeleton />
      ) : goals.error && !goals.data ? (
        <ErrorBlock error={goals.error} onRetry={goals.reload} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Total goals', value: String(rows.length), detail: `${new Set(rows.map((goal) => goal.departmentId)).size} departments`, icon: Target },
              { label: 'Completion rate', value: `${completedGoals} / ${rows.length}`, detail: `${rows.length ? Math.round((completedGoals / rows.length) * 100) : 0}% complete`, icon: CheckCircle2 },
              { label: 'Active now', value: String(activeGoals), detail: `${pausedGoals} paused`, icon: TrendingUp },
              { label: 'Overdue', value: String(overdueGoals), detail: 'Needs a manager checkpoint', icon: Clock },
            ].map((stat) => (
              <Card key={stat.label} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                    <p className="mt-1.5 numeric text-[1.3rem] font-extrabold tracking-[-0.045em] text-[var(--ink)]">{stat.value}</p>
                    <p className="mt-1 text-[9px] text-[var(--ink-muted)]">{stat.detail}</p>
                  </div>
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                    <stat.icon size={14} />
                  </span>
                </div>
              </Card>
            ))}
          </div>

          <Reveal>
            <Card>
              <CardBody className="grid gap-5 lg:grid-cols-[1.1fr_1fr] lg:items-center">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="violet">Portfolio</Badge>
                    <span className="text-[9px] font-semibold text-[var(--ink-muted)]">{rows.length} live goals</span>
                  </div>
                  <div className="mt-3">
                    <StackedBar
                      height={13}
                      segments={[
                        { label: 'Completed', value: completedGoals, color: chartPalette.teal },
                        { label: 'Active', value: activeGoals, color: chartPalette.indigo },
                        { label: 'Paused', value: pausedGoals, color: chartPalette.amber },
                      ]}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Milestones', value: String(totalMilestones) },
                    { label: 'Completed', value: String(completedMilestones) },
                    { label: 'Avg. progress', value: `${averageProgress}%` },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-[var(--line)] bg-[var(--surface-muted)] p-2.5 text-center">
                      <p className="numeric text-[1rem] font-extrabold text-[var(--ink)]">{item.value}</p>
                      <p className="mt-0.5 text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">{item.label}</p>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          </Reveal>

          <div className="grid gap-4 xl:grid-cols-12">
            <Reveal className="xl:col-span-7">
              <Card className="h-full">
                <CardHeader
                  title="Goal pipeline"
                  subtitle="Select a goal to inspect its milestones."
                  action={
                    <Tabs
                      ariaLabel="Filter goals"
                      value={tab}
                      onChange={setTab}
                      options={[
                        { value: 'all', label: 'All', count: rows.length },
                        { value: 'in_progress', label: 'Active', count: activeGoals },
                        { value: 'overdue', label: 'Overdue', count: overdueGoals },
                        { value: 'completed', label: 'Done', count: completedGoals },
                      ]}
                    />
                  }
                />
                <CardBody className="space-y-2">
                  {filtered.length === 0 ? (
                    <div className="py-10 text-center">
                      <p className="text-[0.78rem] font-bold text-[var(--ink)]">No goals in this view</p>
                      <p className="mt-1 text-[0.7rem] text-[var(--ink-muted)]">Create a goal or switch tabs to see the rest of the portfolio.</p>
                    </div>
                  ) : (
                    filtered.map((goal) => {
                      const overdue = isOverdue(goal);
                      return (
                        <button
                          key={goal.id}
                          type="button"
                          className={cn(
                            'w-full rounded-xl border p-3 text-left transition-all',
                            selected?.id === goal.id
                              ? 'border-[var(--accent)]/30 bg-[var(--accent-soft)]/45 shadow-sm'
                              : 'border-[var(--line)] bg-[var(--surface-raised)]/40 hover:-translate-y-0.5 hover:border-[var(--line-strong)]'
                          )}
                          onClick={() => setSelectedId(goal.id)}
                        >
                          <div className="flex items-start gap-2.5">
                            <Avatar name={goal.employeeName} tone="indigo" size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="truncate text-[0.75rem] font-extrabold text-[var(--ink)]">{goal.title}</span>
                                <Badge tone={statusTone[goal.status]}>{goal.status.replace('_', ' ')}</Badge>
                                {overdue ? <Badge tone="rose">Overdue</Badge> : null}
                              </div>
                              <p className="mt-0.5 text-[9px] text-[var(--ink-muted)]">
                                {goal.employeeName} · {goal.employeeCode} · target {goal.targetSkillName ?? 'not set'}
                              </p>
                              <div className="mt-2 flex items-center gap-2">
                                <Progress value={goal.progressPct} tone={overdue ? 'rose' : 'indigo'} className="flex-1" />
                                <span className="numeric w-8 text-right text-[9px] font-bold text-[var(--ink-soft)]">{goal.progressPct}%</span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[8px] font-semibold text-[var(--ink-muted)]">
                                <span className="inline-flex items-center gap-1">
                                  <Flag size={9} /> {goal.milestones.filter((milestone) => milestone.isCompleted).length}/{goal.milestones.length} milestones
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <CalendarClock size={9} /> {goal.dueDate ? `due ${formatDate(goal.dueDate)}` : 'no due date'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </CardBody>
              </Card>
            </Reveal>

            <Reveal className="xl:col-span-5" delay={0.06}>
              <Card className="h-full">
                <CardHeader
                  title="Growth journey"
                  subtitle={selected ? `${selected.employeeName} · ${selected.employeeCode}` : 'Select a goal'}
                  action={selected ? <Badge tone={statusTone[selected.status]}>{selected.status.replace('_', ' ')}</Badge> : null}
                />
                <CardBody>
                  {!selected ? (
                    <p className="py-10 text-center text-[0.72rem] text-[var(--ink-muted)]">No goal selected.</p>
                  ) : (
                    <>
                      <div className="flex flex-col items-center gap-1">
                        <Gauge
                          value={selected.progressPct}
                          label="goal progress"
                          detail={`${selected.milestones.filter((milestone) => milestone.isCompleted).length} of ${selected.milestones.length} milestones complete`}
                          tone={isOverdue(selected) ? chartPalette.rose : chartPalette.indigo}
                          size={166}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-[9px]">
                        <span className="font-semibold text-[var(--ink-muted)]">Target skill</span>
                        <span className="font-bold text-[var(--ink-soft)]">{selected.targetSkillName ?? 'Not set'}</span>
                      </div>
                      <div className="mt-2 flex items-center justify-between rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] px-2.5 py-2 text-[9px]">
                        <span className="font-semibold text-[var(--ink-muted)]">Status</span>
                        <select
                          className="select w-32 py-1 text-[10px]"
                          value={selected.status}
                          onChange={(event) => void changeStatus(event.target.value as GoalStatus)}
                          aria-label="Update goal status"
                        >
                          {(['not_started', 'in_progress', 'paused', 'completed'] as GoalStatus[]).map((status) => (
                            <option key={status} value={status}>{status.replace(/_/g, ' ')}</option>
                          ))}
                        </select>
                      </div>

                      <div className="mt-4 max-h-[19rem] overflow-y-auto pr-1">
                        {selected.milestones.length === 0 ? (
                          <p className="py-4 text-center text-[9px] text-[var(--ink-muted)]">No milestones yet.</p>
                        ) : (
                          <div className="timeline">
                            {selected.milestones.map((milestone) => (
                              <div key={milestone.id} className="timeline-item">
                                <span
                                  className="timeline-dot"
                                  style={{
                                    background: milestone.isCompleted ? chartPalette.teal : 'var(--surface-inset)',
                                    borderColor: 'var(--surface-solid)',
                                  }}
                                />
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
                                    className={cn('mt-0.5', milestone.isCompleted ? 'text-teal-500' : 'text-[var(--ink-faint)]')}
                                    onClick={() => void toggleMilestone(selected.id, milestone.id, !milestone.isCompleted)}
                                    aria-label={milestone.isCompleted ? `Mark ${milestone.title} incomplete` : `Complete ${milestone.title}`}
                                  >
                                    {milestone.isCompleted ? <CheckCircle2 size={13} /> : <CircleDashed size={13} />}
                                  </button>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                      <p className={cn('text-[0.7rem] font-bold', milestone.isCompleted ? 'text-[var(--ink)]' : 'text-[var(--ink-soft)]')}>
                                        {milestone.title}
                                      </p>
                                      <span className="text-[8px] font-semibold text-[var(--ink-muted)]">
                                        {milestone.completedAt ? relativeTime(milestone.completedAt) : 'Planned'}
                                      </span>
                                    </div>
                                    {milestone.notes ? (
                                      <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">{milestone.notes}</p>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-3">
                        <Button variant="secondary" size="sm" onClick={() => setMilestoneOpen(true)}>
                          <Plus size={11} /> Add milestone
                        </Button>
                        {selected.sourceOpportunityTitle ? (
                          <Badge tone="neutral">From {selected.sourceOpportunityTitle}</Badge>
                        ) : null}
                      </div>
                    </>
                  )}
                </CardBody>
              </Card>
            </Reveal>
          </div>
        </>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a growth goal"
        description="Goals are persisted through POST /api/goals and audited. Progress is derived from milestone completion."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void createGoal()}
              disabled={submitting || draft.title.trim().length < 3 || !draft.employeeId}
            >
              <Plus size={13} />
              {submitting ? 'Creating…' : 'Create goal'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Goal title" hint={errors.title}>
            <input
              className="input"
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="e.g. Lead the reliability guild"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            {canChooseEmployee ? (
              <Field label="Owner" hint={errors.employeeId}>
                <select
                  className="select"
                  value={draft.employeeId}
                  onChange={(event) => setDraft((current) => ({ ...current, employeeId: event.target.value }))}
                >
                  <option value="">Select an employee…</option>
                  {employeeOptions.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.fullName} · {employee.departmentCode}
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Owner">
                <input className="input" value={user?.fullName ?? ''} readOnly />
              </Field>
            )}
            <Field label="Target skill (optional)" hint={errors.targetSkillId}>
              <select
                className="select"
                value={draft.targetSkillId}
                onChange={(event) => setDraft((current) => ({ ...current, targetSkillId: event.target.value }))}
              >
                <option value="">No specific skill</option>
                {(skills.data?.items ?? []).map((skill) => (
                  <option key={skill.id} value={skill.id}>{skill.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Target date" hint={errors.dueDate ?? 'YYYY-MM-DD, validated by the backend.'}>
            <input
              className="input"
              type="date"
              value={draft.dueDate}
              onChange={(event) => setDraft((current) => ({ ...current, dueDate: event.target.value }))}
            />
          </Field>
          <Field label="Description (optional)" hint={errors.description}>
            <textarea
              className="textarea min-h-20"
              value={draft.description}
              maxLength={1000}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
              placeholder="What will success look like?"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={milestoneOpen}
        onClose={() => setMilestoneOpen(false)}
        title="Add milestone"
        description="Milestones update the goal's progress percentage."
        footer={
          <>
            <Button variant="secondary" onClick={() => setMilestoneOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void addMilestone()}
              disabled={submitting || milestoneDraft.title.trim().length < 2}
            >
              <Plus size={13} />
              {submitting ? 'Saving…' : 'Add milestone'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Title" hint={errors.title}>
            <input
              className="input"
              value={milestoneDraft.title}
              onChange={(event) => setMilestoneDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="e.g. Complete query plan workshop"
            />
          </Field>
          <Field label="Notes (optional)" hint={errors.notes}>
            <textarea
              className="textarea min-h-20"
              value={milestoneDraft.notes}
              maxLength={500}
              onChange={(event) => setMilestoneDraft((current) => ({ ...current, notes: event.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      {!goals.loading && rows.length === 0 ? (
        <div className="flex justify-center">
          <Button variant="soft" onClick={() => setCreateOpen(true)}>
            <Plus size={12} /> Create the first growth goal
          </Button>
        </div>
      ) : null}
    </div>
  );
}
