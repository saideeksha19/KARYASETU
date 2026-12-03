import { useMemo, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  EyeOff,
  ListChecks,
  Plus,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { AreaChart, chartPalette, Gauge, MiniColumns, StackedBar } from '../components/charts';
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
  Select,
  Tabs,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock, LoadingBlock, TableSkeleton } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import { api } from '../lib/api';
import {
  apiErrorMessage,
  apiFieldErrors,
  currentWeekStartDate,
  downloadCsv,
  localDateString,
  useApiResource,
} from '../lib/useApiResource';
import { formatHours, formatPercent, relativeTime, titleCase } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import type {
  WorkloadAnalytics,
  WorkloadCheckin,
  WorkloadFollowup,
  WorkloadTask,
} from '../types/api';

type WorkloadTab = 'distribution' | 'tasks' | 'checkins' | 'followups';

const bandTone: Record<string, 'rose' | 'teal' | 'amber'> = {
  overallocated: 'rose',
  balanced: 'teal',
  underutilized: 'amber',
};

const priorityTone: Record<WorkloadTask['priority'], 'neutral' | 'indigo' | 'amber' | 'rose'> = {
  low: 'neutral',
  medium: 'indigo',
  high: 'amber',
  critical: 'rose',
};

const taskStatusTone: Record<WorkloadTask['status'], 'neutral' | 'indigo' | 'teal'> = {
  assigned: 'neutral',
  in_progress: 'indigo',
  completed: 'teal',
};

const split = [
  { key: 'overallocated' as const, label: 'Overallocated', color: chartPalette.rose },
  { key: 'balanced' as const, label: 'Balanced', color: chartPalette.teal },
  { key: 'underutilized' as const, label: 'Underutilized', color: chartPalette.slate },
];

export function WorkloadPage() {
  const { user, pushToast } = useApp();
  const isAdmin = user?.role === 'admin';
  const isManager = isAdmin || user?.role === 'manager';

  const [tab, setTab] = useState<WorkloadTab>('distribution');
  const [department, setDepartment] = useState('all');
  const [taskStatus, setTaskStatus] = useState('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [taskOpen, setTaskOpen] = useState(false);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [followupOpen, setFollowupOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<WorkloadTask | null>(null);

  const [taskDraft, setTaskDraft] = useState({
    employeeId: '',
    title: '',
    projectArea: '',
    estimatedHours: '8',
    priority: 'medium',
    dueDate: localDateString(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
  });
  const [checkinDraft, setCheckinDraft] = useState({
    employeeId: '',
    weekStartDate: currentWeekStartDate(),
    regularHours: '40',
    overtimeHours: '0',
    energyLevel: '3',
    note: '',
    privacyLevel: 'aggregate_only',
  });
  const [followupDraft, setFollowupDraft] = useState({
    employeeId: '',
    actionType: 'checkin_meeting',
    notes: '',
    status: 'planned',
  });

  const analytics = useApiResource<WorkloadAnalytics>(() => api.workloadAnalytics(), [user?.role]);
  const tasks = useApiResource(
    () =>
      api.tasks({
        pageSize: 50,
        departmentId: department === 'all' ? undefined : Number(department),
        status: taskStatus === 'all' ? undefined : taskStatus,
        overdueOnly: overdueOnly || undefined,
      }),
    [department, taskStatus, overdueOnly]
  );
  const checkins = useApiResource(
    () =>
      api.checkins({
        pageSize: 50,
        departmentId: department === 'all' ? undefined : Number(department),
      }),
    [department]
  );
  const followups = useApiResource(
    () =>
      api.followups({
        pageSize: 50,
        departmentId: department === 'all' ? undefined : Number(department),
      }),
    [department]
  );
  const employees = useApiResource(
    () => api.employees({ pageSize: 100, status: 'all' }),
    [user?.role],
    { enabled: isManager }
  );

  const data = analytics.data;
  const taskRows = tasks.data?.items ?? [];
  const checkinRows = checkins.data?.items ?? [];
  const followupRows = followups.data?.items ?? [];
  const employeeOptions = employees.data?.items ?? [];
  const departments = data?.departmentWorkloads ?? [];

  const departmentRows = useMemo(() => {
    if (!data) return [];
    return data.departmentWorkloads.map((dept) => {
      const members = data.workloadDistribution.filter((row) => row.departmentId === dept.departmentId);
      return {
        ...dept,
        overallocated: members.filter((row) => row.loadBand === 'overallocated').length,
        balanced: members.filter((row) => row.loadBand === 'balanced').length,
        underutilized: members.filter((row) => row.loadBand === 'underutilized').length,
      };
    });
  }, [data]);

  const watchlist = useMemo(() => {
    if (!data) return [];
    if (department === 'all') return data.workloadDistribution;
    return data.workloadDistribution.filter((row) => row.departmentId === Number(department));
  }, [data, department]);

  const weeklyTrends = data?.checkInOverview.weeklyTrends ?? [];

  const exportSnapshot = () => {
    if (!data) {
      pushToast({ title: 'Nothing to export yet', tone: 'amber' });
      return;
    }
    downloadCsv('karyasetu-workload.csv', [
      ['Department', 'Headcount', 'Capacity hours', 'Assigned hours', 'Utilization %', 'Overdue tasks'],
      ...departmentRows.map((row) => [
        row.departmentName,
        row.activeWorkforceCount,
        row.totalWeeklyCapacityHours,
        row.activeAssignedHours,
        row.utilizationPct,
        row.overdueTaskCount,
      ]),
    ]);
    pushToast({ title: 'Workload snapshot exported', description: 'Aggregate capacity only — no private check-in detail.', tone: 'teal' });
  };

  const createTask = async () => {
    if (!taskDraft.employeeId) {
      setErrors({ employeeId: 'Select an employee.' });
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      await api.createTask({
        employeeId: Number(taskDraft.employeeId),
        title: taskDraft.title,
        projectArea: taskDraft.projectArea,
        estimatedHours: Number(taskDraft.estimatedHours),
        priority: taskDraft.priority as WorkloadTask['priority'],
        dueDate: taskDraft.dueDate || null,
      });
      setTaskOpen(false);
      setTaskDraft((current) => ({ ...current, title: '', projectArea: '' }));
      pushToast({ title: 'Task created', tone: 'teal' });
      tasks.reload();
      analytics.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not create task', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const changeTaskStatus = async (task: WorkloadTask, status: WorkloadTask['status']) => {
    try {
      await api.updateTask(task.id, { status });
      pushToast({ title: 'Task updated', description: `${task.title} → ${titleCase(status)}`, tone: 'teal' });
      tasks.reload();
      analytics.reload();
    } catch (error) {
      pushToast({ title: 'Could not update task', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  const deleteTask = async () => {
    if (!confirmDelete) return;
    setSubmitting(true);
    try {
      await api.deleteTask(confirmDelete.id);
      pushToast({ title: 'Task deleted', tone: 'teal' });
      setConfirmDelete(null);
      tasks.reload();
      analytics.reload();
    } catch (error) {
      pushToast({ title: 'Could not delete task', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const createCheckin = async () => {
    setSubmitting(true);
    setErrors({});
    try {
      await api.createCheckin({
        employeeId: isManager && checkinDraft.employeeId ? Number(checkinDraft.employeeId) : undefined,
        weekStartDate: checkinDraft.weekStartDate,
        regularHours: Number(checkinDraft.regularHours),
        overtimeHours: Number(checkinDraft.overtimeHours),
        energyLevel: Number(checkinDraft.energyLevel),
        note: checkinDraft.note || null,
        privacyLevel: checkinDraft.privacyLevel as WorkloadCheckin['privacyLevel'],
      });
      setCheckinOpen(false);
      setCheckinDraft((current) => ({ ...current, note: '' }));
      pushToast({ title: 'Check-in saved', description: 'Aggregate analytics refresh immediately.', tone: 'teal' });
      checkins.reload();
      analytics.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not save check-in', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const createFollowup = async () => {
    if (!followupDraft.employeeId) {
      setErrors({ employeeId: 'Select an employee.' });
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      await api.createFollowup({
        employeeId: Number(followupDraft.employeeId),
        actionType: followupDraft.actionType as WorkloadFollowup['actionType'],
        notes: followupDraft.notes,
        status: followupDraft.status as WorkloadFollowup['status'],
      });
      setFollowupOpen(false);
      setFollowupDraft((current) => ({ ...current, notes: '' }));
      pushToast({ title: 'Follow-up recorded', tone: 'teal' });
      followups.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not record follow-up', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const updateFollowupStatus = async (followup: WorkloadFollowup, status: WorkloadFollowup['status']) => {
    try {
      await api.updateFollowup(followup.id, { status });
      pushToast({ title: 'Follow-up updated', tone: 'teal' });
      followups.reload();
    } catch (error) {
      pushToast({ title: 'Could not update follow-up', description: apiErrorMessage(error), tone: 'rose' });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Capacity & wellbeing"
        title="Workload pulse"
        description="Live capacity, task pressure and aggregate wellbeing signals. Privacy is enforced by the backend query, not just the interface."
        actions={
          <>
            <Badge tone="teal" dot>Live data</Badge>
            <Button variant="secondary" onClick={exportSnapshot}>
              <Download size={13} />
              Export snapshot
            </Button>
          </>
        }
      />

      {analytics.loading && !data ? (
        <CardsSkeleton />
      ) : analytics.error && !data ? (
        <ErrorBlock error={analytics.error} onRetry={analytics.reload} />
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Weekly capacity', value: data.summary.totalWeeklyCapacityHours, suffix: 'h', detail: `${data.summary.activeWorkforceCount} people`, icon: Users },
              { label: 'Assigned hours', value: data.summary.activeAssignedHours, suffix: 'h', detail: `${data.summary.activeTaskCount} active tasks`, icon: Zap },
              { label: 'Utilization', value: Math.round(data.summary.utilizationPct), suffix: '%', detail: `${data.summary.overallocatedCount} overallocated`, icon: Activity },
              { label: 'Overdue tasks', value: data.summary.overdueTaskCount, suffix: '', detail: `${data.summary.completedTaskCount} completed`, icon: TrendingUp },
            ].map((stat) => (
              <Card key={stat.label} className="p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                    <p className="mt-1.5 numeric text-[1.35rem] font-extrabold tracking-[-0.05em] text-[var(--ink)]">
                      <CountUp value={stat.value} suffix={stat.suffix} />
                    </p>
                    <p className="mt-1 text-[9px] text-[var(--ink-muted)]">{stat.detail}</p>
                  </div>
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--ink-muted)]">
                    <stat.icon size={14} />
                  </span>
                </div>
              </Card>
            ))}
          </div>

          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <Tabs
              ariaLabel="Workload views"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'distribution', label: 'Distribution' },
                { value: 'tasks', label: 'Tasks', count: tasks.data?.pagination.totalItems },
                { value: 'checkins', label: 'Check-ins', count: checkins.data?.pagination.totalItems },
                { value: 'followups', label: 'Follow-ups', count: followups.data?.pagination.totalItems },
              ]}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filter by department" className="w-44">
                <option value="all">All departments</option>
                {departments.map((item) => (
                  <option key={item.departmentId} value={item.departmentId}>{item.departmentName}</option>
                ))}
              </Select>
              {isManager ? (
                <Button variant="primary" size="sm" onClick={() => setTaskOpen(true)}>
                  <Plus size={12} /> New task
                </Button>
              ) : null}
            </div>
          </div>

          {tab === 'distribution' ? (
            <div className="grid gap-4 xl:grid-cols-12">
              <Reveal className="xl:col-span-4">
                <Card className="h-full">
                  <CardHeader title="Capacity balance" subtitle="Assigned hours against weekly capacity." action={<Badge tone="teal" dot>Live rule</Badge>} />
                  <CardBody>
                    <Gauge
                      value={data.summary.utilizationPct}
                      label="utilized"
                      detail={`${formatHours(data.summary.activeAssignedHours)} of ${formatHours(data.summary.totalWeeklyCapacityHours)}`}
                      size={178}
                    />
                    <div className="mt-3">
                      <StackedBar
                        height={11}
                        segments={split.map((item) => ({
                          label: item.label,
                          value: item.key === 'overallocated' ? data.summary.overallocatedCount : item.key === 'balanced' ? data.summary.balancedCount : data.summary.underutilizedCount,
                          color: item.color,
                        }))}
                      />
                    </div>
                    <div className="mt-3 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                      Balanced range is 50–100% of capacity. Individual notes and energy levels are never exposed in aggregate analytics.
                    </div>
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal className="xl:col-span-8" delay={0.05}>
                <Card className="h-full">
                  <CardHeader
                    title="Check-in participation"
                    subtitle="Aggregate weekly signals. Under-threshold weeks are suppressed."
                    action={<Badge tone="violet">Min. {data.checkInOverview.minimumContributorsRequired} contributors</Badge>}
                  />
                  <CardBody>
                    {weeklyTrends.length === 0 ? (
                      <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No check-ins recorded for this scope yet.</p>
                    ) : (
                      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
                        <div>
                          <AreaChart
                            labels={weeklyTrends.map((week) => week.weekStartDate.slice(5))}
                            series={[
                              {
                                name: 'Avg regular hours',
                                color: chartPalette.indigo,
                                values: weeklyTrends.map((week) => week.averageRegularHours ?? 0),
                              },
                            ]}
                            height={190}
                            valueSuffix="h"
                          />
                        </div>
                        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-muted)] p-3">
                          <div className="flex items-center justify-between">
                            <p className="text-[9px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">Average energy</p>
                            <Badge tone="teal">/5</Badge>
                          </div>
                          <div className="mt-3">
                            <MiniColumns
                              height={106}
                              suffix="/5"
                              items={weeklyTrends.map((week) => ({
                                label: week.weekStartDate.slice(5),
                                value: week.averageEnergyLevel ?? 0,
                                color: 'linear-gradient(180deg,#2dd4bf,#0f766e)',
                              }))}
                            />
                          </div>
                          <p className="mt-2 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                            {data.checkInOverview.suppressed
                              ? data.checkInOverview.suppressionReason
                              : `Current average: ${(data.checkInOverview.averageEnergyLevel ?? 0).toFixed(1)}/5 across ${data.checkInOverview.contributorCount} contributors.`}
                          </p>
                        </div>
                      </div>
                    )}
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal className="xl:col-span-8" delay={0.04}>
                <Card className="h-full">
                  <CardHeader
                    title="Department distribution"
                    subtitle="How capacity is spread across teams this week."
                    action={<Badge tone="neutral">{data.summary.activeWorkforceCount} people</Badge>}
                  />
                  <CardBody className="space-y-3.5">
                    {departmentRows.map((row) => {
                      const total = row.overallocated + row.balanced + row.underutilized || 1;
                      return (
                        <div key={row.departmentId}>
                          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="grid h-5 w-5 place-items-center rounded-md bg-[var(--surface-muted)] text-[7px] font-extrabold text-[var(--ink-muted)]">{row.departmentCode}</span>
                              <span className="text-[0.72rem] font-semibold text-[var(--ink-soft)]">{row.departmentName}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[9px] font-semibold text-[var(--ink-muted)]">
                              <span>{row.activeWorkforceCount} people</span>
                              <span>·</span>
                              <span>{formatHours(row.activeAssignedHours)} assigned</span>
                              <Badge tone={row.utilizationPct > 100 ? 'rose' : row.utilizationPct >= 50 ? 'teal' : 'amber'}>
                                {formatPercent(row.utilizationPct)}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex h-2 gap-[2px] overflow-hidden rounded-full">
                            <div className="rounded-full" style={{ width: `${(row.overallocated / total) * 100}%`, background: chartPalette.rose }} title={`${row.overallocated} overallocated`} />
                            <div className="rounded-full" style={{ width: `${(row.balanced / total) * 100}%`, background: chartPalette.teal }} title={`${row.balanced} balanced`} />
                            <div className="rounded-full" style={{ width: `${(row.underutilized / total) * 100}%`, background: chartPalette.slate }} title={`${row.underutilized} underutilized`} />
                          </div>
                        </div>
                      );
                    })}
                    {departmentRows.length === 0 ? (
                      <p className="py-6 text-center text-[0.72rem] text-[var(--ink-muted)]">No department workload data in this scope.</p>
                    ) : null}
                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-[var(--line)] pt-3">
                      {split.map((item) => (
                        <span key={item.key} className="inline-flex items-center gap-1.5 text-[9px] font-semibold text-[var(--ink-muted)]">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
                          {item.label}
                        </span>
                      ))}
                    </div>
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal className="xl:col-span-4" delay={0.09}>
                <Card className="h-full border-[var(--accent)]/20 bg-[var(--accent-soft)]/25">
                  <CardHeader title="Workload privacy" subtitle="Built into the query and the interface." action={<ShieldCheck size={16} className="text-teal-500" />} />
                  <CardBody className="space-y-3">
                    {[
                      { icon: EyeOff, title: 'Aggregate-only responses', detail: 'Notes and individual energy levels are never included in aggregate analytics.' },
                      { icon: Users, title: `Minimum ${data.checkInOverview.minimumContributorsRequired} contributors`, detail: 'Suppressed when fewer distinct non-archived people contribute.' },
                      { icon: ShieldCheck, title: 'Manager notes stay private', detail: 'Follow-up notes are hidden from employee-facing workload summaries by the backend.' },
                    ].map((item) => (
                      <div key={item.title} className="flex gap-2.5">
                        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[var(--surface-raised)] text-[var(--teal)]">
                          <item.icon size={13} />
                        </span>
                        <div>
                          <p className="text-[0.7rem] font-bold text-[var(--ink)]">{item.title}</p>
                          <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">{item.detail}</p>
                        </div>
                      </div>
                    ))}
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal className="xl:col-span-12" delay={0.04}>
                <Card>
                  <CardHeader
                    title="Team load watchlist"
                    subtitle="Per-person utilization from active assigned hours. Private check-in detail is never rendered."
                    action={<Badge tone="neutral">{watchlist.length} people</Badge>}
                  />
                  <CardBody className="pt-0">
                    <div className="table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Person</th>
                            <th>Department</th>
                            <th>Assigned</th>
                            <th>Capacity</th>
                            <th>Load</th>
                            <th className="text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {watchlist.map((row) => (
                            <tr key={row.employeeId}>
                              <td>
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={row.fullName} tone="indigo" size="sm" />
                                  <div>
                                    <p className="font-bold text-[var(--ink)]">{row.fullName}</p>
                                    <p className="text-[9px] text-[var(--ink-muted)]">{row.employeeCode}</p>
                                  </div>
                                </div>
                              </td>
                              <td>{row.departmentCode}</td>
                              <td className="numeric">{formatHours(row.activeAssignedHours)}</td>
                              <td className="numeric">{formatHours(row.weeklyCapacityHours)}</td>
                              <td>
                                <div className="flex items-center gap-2">
                                  <Progress
                                    value={row.utilizationPct}
                                    tone={row.utilizationPct > 100 ? 'rose' : row.utilizationPct >= 50 ? 'teal' : 'amber'}
                                    className="w-20"
                                    label={`${row.fullName} load`}
                                  />
                                  <span className={cn('numeric text-[10px] font-bold', row.utilizationPct > 100 ? 'text-rose-500' : 'text-[var(--ink-soft)]')}>
                                    {Math.round(row.utilizationPct)}%
                                  </span>
                                </div>
                              </td>
                              <td className="text-right">
                                <Badge tone={bandTone[row.loadBand] ?? 'neutral'} dot>{titleCase(row.loadBand)}</Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {watchlist.length === 0 ? (
                      <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No people in this department scope.</p>
                    ) : null}
                  </CardBody>
                </Card>
              </Reveal>
            </div>
          ) : null}

          {tab === 'tasks' ? (
            <Card>
              <CardHeader
                title="Workload tasks"
                subtitle="Tasks drive assigned hours. Status changes are persisted and audited."
                action={
                  <div className="flex flex-wrap items-center gap-2">
                    <Select value={taskStatus} onChange={(event) => setTaskStatus(event.target.value)} aria-label="Filter by task status" className="w-36">
                      <option value="all">All statuses</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In progress</option>
                      <option value="completed">Completed</option>
                    </Select>
                    <button
                      type="button"
                      className={cn('chip', overdueOnly && 'is-active')}
                      aria-pressed={overdueOnly}
                      onClick={() => setOverdueOnly((current) => !current)}
                    >
                      Overdue only
                    </button>
                  </div>
                }
              />
              {tasks.loading && !tasks.data ? (
                <TableSkeleton />
              ) : tasks.error && !tasks.data ? (
                <CardBody><ErrorBlock error={tasks.error} onRetry={tasks.reload} compact /></CardBody>
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Task</th>
                          <th>Owner</th>
                          <th>Project</th>
                          <th>Hours</th>
                          <th>Priority</th>
                          <th>Due</th>
                          <th>Status</th>
                          {isManager ? <th className="text-right">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {taskRows.map((task) => (
                          <tr key={task.id}>
                            <td>
                              <p className="font-bold text-[var(--ink)]">{task.title}</p>
                              {task.isOverdue ? <Badge tone="rose">Overdue</Badge> : null}
                            </td>
                            <td>
                              <p className="text-[10px] font-semibold text-[var(--ink-soft)]">{task.employeeName}</p>
                              <p className="text-[9px] text-[var(--ink-muted)]">{task.employeeCode}</p>
                            </td>
                            <td className="text-[10px] text-[var(--ink-muted)]">{task.projectArea || '—'}</td>
                            <td className="numeric">{formatHours(task.estimatedHours)}</td>
                            <td><Badge tone={priorityTone[task.priority]}>{task.priority}</Badge></td>
                            <td className="whitespace-nowrap text-[9px] text-[var(--ink-muted)]">{task.dueDate ?? '—'}</td>
                            <td>
                              <select
                                className="select w-32 py-1 text-[10px]"
                                value={task.status}
                                aria-label={`Update status for ${task.title}`}
                                onChange={(event) => void changeTaskStatus(task, event.target.value as WorkloadTask['status'])}
                              >
                                {(['assigned', 'in_progress', 'completed'] as WorkloadTask['status'][]).map((status) => (
                                  <option key={status} value={status}>{titleCase(status)}</option>
                                ))}
                              </select>
                            </td>
                            {isManager ? (
                              <td className="text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <Badge tone={taskStatusTone[task.status]}>{titleCase(task.status)}</Badge>
                                  <Button variant="ghost" size="icon" aria-label={`Delete ${task.title}`} onClick={() => setConfirmDelete(task)}>
                                    <Trash2 size={12} />
                                  </Button>
                                </div>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {taskRows.length === 0 ? (
                    <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No tasks match these filters.</p>
                  ) : null}
                  <div className="border-t border-[var(--line)] px-4 py-3 text-[9px] text-[var(--ink-muted)]">
                    {tasks.data ? `Showing ${taskRows.length} of ${tasks.data.pagination.totalItems} tasks · page ${tasks.data.pagination.page} of ${tasks.data.pagination.totalPages}` : null}
                  </div>
                </>
              )}
            </Card>
          ) : null}

          {tab === 'checkins' ? (
            <Card>
              <CardHeader
                title="Weekly check-ins"
                subtitle="Voluntary check-ins. Redacted rows hide note and energy detail for viewers without permission."
                action={
                  <Button variant="primary" size="sm" onClick={() => setCheckinOpen(true)}>
                    <Plus size={12} /> Log check-in
                  </Button>
                }
              />
              {checkins.loading && !checkins.data ? (
                <TableSkeleton />
              ) : checkins.error && !checkins.data ? (
                <CardBody><ErrorBlock error={checkins.error} onRetry={checkins.reload} compact /></CardBody>
              ) : (
                <>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Person</th>
                          <th>Week</th>
                          <th>Regular</th>
                          <th>Overtime</th>
                          <th>Energy</th>
                          <th>Privacy</th>
                          <th>Note</th>
                        </tr>
                      </thead>
                      <tbody>
                        {checkinRows.map((checkin) => (
                          <tr key={checkin.id}>
                            <td>
                              <p className="text-[10px] font-semibold text-[var(--ink-soft)]">{checkin.employeeName}</p>
                              <p className="text-[9px] text-[var(--ink-muted)]">{checkin.departmentCode}</p>
                            </td>
                            <td className="whitespace-nowrap text-[9px] text-[var(--ink-muted)]">{checkin.weekStartDate}</td>
                            <td className="numeric">{formatHours(checkin.regularHours)}</td>
                            <td className="numeric">{formatHours(checkin.overtimeHours)}</td>
                            <td>{checkin.privacyRedacted ? <Badge tone="neutral">Hidden</Badge> : <Badge tone="teal">{checkin.energyLevel}/5</Badge>}</td>
                            <td><Badge tone={checkin.privacyLevel === 'manager_visible' ? 'violet' : 'neutral'}>{titleCase(checkin.privacyLevel)}</Badge></td>
                            <td className="max-w-xs text-[10px] leading-relaxed text-[var(--ink-muted)]">
                              {checkin.privacyRedacted ? 'Redacted' : checkin.note || '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {checkinRows.length === 0 ? (
                    <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No check-ins recorded in this scope yet.</p>
                  ) : null}
                </>
              )}
            </Card>
          ) : null}

          {tab === 'followups' ? (
            <Card>
              <CardHeader
                title="Manager follow-ups"
                subtitle="Recorded actions for workload rebalancing, scope adjustments and recovery time."
                action={
                  isManager ? (
                    <Button variant="primary" size="sm" onClick={() => setFollowupOpen(true)}>
                      <Plus size={12} /> New follow-up
                    </Button>
                  ) : null
                }
              />
              {followups.loading && !followups.data ? (
                <LoadingBlock />
              ) : followups.error && !followups.data ? (
                <CardBody><ErrorBlock error={followups.error} onRetry={followups.reload} compact /></CardBody>
              ) : followupRows.length === 0 ? (
                <CardBody>
                  <p className="py-8 text-center text-[0.72rem] text-[var(--ink-muted)]">No follow-ups recorded in this scope.</p>
                </CardBody>
              ) : (
                <CardBody className="space-y-2.5">
                  {followupRows.map((followup) => (
                    <div key={followup.id} className="rounded-xl border border-[var(--line)] bg-[var(--surface-raised)]/50 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <ListChecks size={13} className="text-[var(--ink-muted)]" />
                        <span className="text-[0.75rem] font-extrabold text-[var(--ink)]">{followup.employeeName}</span>
                        <Badge tone="violet">{titleCase(followup.actionType)}</Badge>
                        <span className="text-[9px] text-[var(--ink-muted)]">{relativeTime(followup.createdAt)}</span>
                        {isManager ? (
                          <select
                            className="select ml-auto w-32 py-1 text-[10px]"
                            value={followup.status}
                            aria-label={`Update follow-up for ${followup.employeeName}`}
                            onChange={(event) => void updateFollowupStatus(followup, event.target.value as WorkloadFollowup['status'])}
                          >
                            {(['planned', 'in_progress', 'completed'] as WorkloadFollowup['status'][]).map((status) => (
                              <option key={status} value={status}>{titleCase(status)}</option>
                            ))}
                          </select>
                        ) : (
                          <Badge tone={followup.status === 'completed' ? 'teal' : 'amber'} className="ml-auto">{titleCase(followup.status)}</Badge>
                        )}
                      </div>
                      {followup.notes ? (
                        <div className="mt-1.5 flex items-center gap-1.5 text-[9px] text-[var(--ink-muted)]">
                          <CheckCircle2 size={10} />
                          <p className="text-[10px] leading-relaxed">{followup.notes}</p>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </CardBody>
              )}
            </Card>
          ) : null}
        </>
      ) : null}

      <Modal
        open={taskOpen}
        onClose={() => setTaskOpen(false)}
        title="Create a workload task"
        description="Persisted through POST /api/tasks. Active assigned hours update immediately."
        footer={
          <>
            <Button variant="secondary" onClick={() => setTaskOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void createTask()}
              disabled={submitting || taskDraft.title.trim().length < 2 || !taskDraft.employeeId}
            >
              <Plus size={13} />
              {submitting ? 'Creating…' : 'Create task'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Employee" hint={errors.employeeId}>
            <select
              className="select"
              value={taskDraft.employeeId}
              onChange={(event) => setTaskDraft((current) => ({ ...current, employeeId: event.target.value }))}
            >
              <option value="">Select an employee…</option>
              {employeeOptions.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.departmentCode}</option>
              ))}
            </select>
          </Field>
          <Field label="Task title" hint={errors.title}>
            <input
              className="input"
              value={taskDraft.title}
              onChange={(event) => setTaskDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="e.g. Stabilise ingestion retries"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Project area" hint={errors.projectArea}>
              <input
                className="input"
                value={taskDraft.projectArea}
                onChange={(event) => setTaskDraft((current) => ({ ...current, projectArea: event.target.value }))}
              />
            </Field>
            <Field label="Estimated hours" hint={errors.estimatedHours}>
              <input
                className="input"
                type="number"
                min={0.5}
                max={200}
                step={0.5}
                value={taskDraft.estimatedHours}
                onChange={(event) => setTaskDraft((current) => ({ ...current, estimatedHours: event.target.value }))}
              />
            </Field>
            <Field label="Priority" hint={errors.priority}>
              <select
                className="select"
                value={taskDraft.priority}
                onChange={(event) => setTaskDraft((current) => ({ ...current, priority: event.target.value }))}
              >
                {['low', 'medium', 'high', 'critical'].map((priority) => (
                  <option key={priority} value={priority}>{titleCase(priority)}</option>
                ))}
              </select>
            </Field>
            <Field label="Due date" hint={errors.dueDate}>
              <input
                className="input"
                type="date"
                value={taskDraft.dueDate}
                onChange={(event) => setTaskDraft((current) => ({ ...current, dueDate: event.target.value }))}
              />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal
        open={checkinOpen}
        onClose={() => setCheckinOpen(false)}
        title="Log a weekly check-in"
        description="Check-ins are voluntary. Aggregate analytics only expose notes when privacy rules allow it."
        footer={
          <>
            <Button variant="secondary" onClick={() => setCheckinOpen(false)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void createCheckin()} disabled={submitting}>
              {submitting ? 'Saving…' : 'Save check-in'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {isManager ? (
            <Field label="Employee" hint={errors.employeeId ?? 'Leave blank to record your own check-in.'}>
              <select
                className="select"
                value={checkinDraft.employeeId}
                onChange={(event) => setCheckinDraft((current) => ({ ...current, employeeId: event.target.value }))}
              >
                <option value="">Myself</option>
                {employeeOptions.map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.departmentCode}</option>
                ))}
              </select>
            </Field>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Week start (Monday)" hint={errors.weekStartDate}>
              <input
                className="input"
                type="date"
                value={checkinDraft.weekStartDate}
                onChange={(event) => setCheckinDraft((current) => ({ ...current, weekStartDate: event.target.value }))}
              />
            </Field>
            <Field label="Energy level (1–5)" hint={errors.energyLevel}>
              <input
                className="input"
                type="number"
                min={1}
                max={5}
                value={checkinDraft.energyLevel}
                onChange={(event) => setCheckinDraft((current) => ({ ...current, energyLevel: event.target.value }))}
              />
            </Field>
            <Field label="Regular hours" hint={errors.regularHours}>
              <input
                className="input"
                type="number"
                min={0}
                max={80}
                value={checkinDraft.regularHours}
                onChange={(event) => setCheckinDraft((current) => ({ ...current, regularHours: event.target.value }))}
              />
            </Field>
            <Field label="Overtime hours" hint={errors.overtimeHours}>
              <input
                className="input"
                type="number"
                min={0}
                max={60}
                value={checkinDraft.overtimeHours}
                onChange={(event) => setCheckinDraft((current) => ({ ...current, overtimeHours: event.target.value }))}
              />
            </Field>
          </div>
          <Field label="Privacy" hint={errors.privacyLevel}>
            <select
              className="select"
              value={checkinDraft.privacyLevel}
              onChange={(event) => setCheckinDraft((current) => ({ ...current, privacyLevel: event.target.value }))}
            >
              <option value="aggregate_only">Aggregate only</option>
              <option value="manager_visible">Visible to my manager</option>
            </select>
          </Field>
          <Field label="Note (optional)" hint={errors.note}>
            <textarea
              className="textarea min-h-20"
              maxLength={500}
              value={checkinDraft.note}
              onChange={(event) => setCheckinDraft((current) => ({ ...current, note: event.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={followupOpen}
        onClose={() => setFollowupOpen(false)}
        title="Record a manager follow-up"
        description="Follow-up notes are restricted to admin and manager roles by the backend."
        footer={
          <>
            <Button variant="secondary" onClick={() => setFollowupOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void createFollowup()}
              disabled={submitting || followupDraft.notes.trim().length < 3 || !followupDraft.employeeId}
            >
              {submitting ? 'Saving…' : 'Record follow-up'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <Field label="Employee" hint={errors.employeeId}>
            <select
              className="select"
              value={followupDraft.employeeId}
              onChange={(event) => setFollowupDraft((current) => ({ ...current, employeeId: event.target.value }))}
            >
              <option value="">Select an employee…</option>
              {employeeOptions.map((employee) => (
                <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.departmentCode}</option>
              ))}
            </select>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Action" hint={errors.actionType}>
              <select
                className="select"
                value={followupDraft.actionType}
                onChange={(event) => setFollowupDraft((current) => ({ ...current, actionType: event.target.value }))}
              >
                {['task_rebalance', 'scope_adjustment', 'checkin_meeting', 'recovery_time'].map((action) => (
                  <option key={action} value={action}>{titleCase(action)}</option>
                ))}
              </select>
            </Field>
            <Field label="Status" hint={errors.status}>
              <select
                className="select"
                value={followupDraft.status}
                onChange={(event) => setFollowupDraft((current) => ({ ...current, status: event.target.value }))}
              >
                {['planned', 'in_progress', 'completed'].map((status) => (
                  <option key={status} value={status}>{titleCase(status)}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Notes" hint={errors.notes ?? 'At least 3 characters. Visible to admins and managers only.'}>
            <textarea
              className="textarea min-h-24"
              maxLength={1000}
              value={followupDraft.notes}
              onChange={(event) => setFollowupDraft((current) => ({ ...current, notes: event.target.value }))}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(confirmDelete)}
        onClose={() => setConfirmDelete(null)}
        title="Delete task"
        description="Deleting a task removes its estimated hours from assigned workload."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(null)} disabled={submitting}>Cancel</Button>
            <Button variant="danger" onClick={() => void deleteTask()} disabled={submitting}>
              <Trash2 size={12} />
              {submitting ? 'Deleting…' : 'Delete task'}
            </Button>
          </>
        }
      >
        <p className="text-[0.78rem] leading-relaxed text-[var(--ink-soft)]">
          Delete <span className="font-bold">{confirmDelete?.title}</span> for {confirmDelete?.employeeName}? This action is audited and cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
