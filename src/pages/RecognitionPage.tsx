import { useMemo, useState } from 'react';
import {
  Award,
  Heart,
  Plus,
  Quote,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { DonutChart, MiniColumns, chartPalette } from '../components/charts';
import { CountUp, Reveal } from '../components/motion';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Select,
} from '../components/ui/primitives';
import { CardsSkeleton, ErrorBlock, LoadingBlock } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import { api } from '../lib/api';
import {
  apiErrorMessage,
  apiFieldErrors,
  useApiResource,
} from '../lib/useApiResource';
import { relativeTime, titleCase } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import type { Recognition, RecognitionCategory, RecognitionInput } from '../types/api';

type CategoryFilter = 'all' | RecognitionCategory;

const categoryLabels: Record<RecognitionCategory, string> = {
  delivery_impact: 'Delivery impact',
  technical_craft: 'Technical craft',
  collaboration: 'Collaboration',
  mentorship: 'Mentorship',
  innovation: 'Innovation',
};

const categoryColors: Record<RecognitionCategory, string> = {
  delivery_impact: chartPalette.indigo,
  technical_craft: chartPalette.violet,
  collaboration: chartPalette.teal,
  mentorship: chartPalette.amber,
  innovation: chartPalette.rose,
};

const categoryTone: Record<RecognitionCategory, 'indigo' | 'violet' | 'teal' | 'amber' | 'rose'> = {
  delivery_impact: 'indigo',
  technical_craft: 'violet',
  collaboration: 'teal',
  mentorship: 'amber',
  innovation: 'rose',
};

const emptyDraft = {
  recipientEmployeeId: '',
  category: 'technical_craft' as RecognitionCategory,
  title: '',
  message: '',
};

export function RecognitionPage() {
  const { user, pushToast } = useApp();
  const isAdmin = user?.role === 'admin';
  const canNominate = isAdmin || user?.role === 'manager';

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [liked, setLiked] = useState<Record<number, boolean>>({});
  const [nominateOpen, setNominateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState(emptyDraft);
  const [moderating, setModerating] = useState<Recognition | null>(null);
  const [moderationReason, setModerationReason] = useState('');

  const recognitions = useApiResource(
    () =>
      api.recognitions({
        pageSize: 50,
        moderationStatus: 'approved',
        category: category === 'all' ? undefined : category,
      }),
    [category, user?.role]
  );
  const queue = useApiResource(
    () => api.recognitions({ pageSize: 25, moderationStatus: 'flagged' }),
    [user?.role],
    { enabled: isAdmin }
  );
  const employees = useApiResource(
    () => api.employees({ pageSize: 100, status: 'active' }),
    [user?.role],
    { enabled: canNominate }
  );

  const rows = recognitions.data?.items ?? [];
  const queueRows = queue.data?.items ?? [];
  const employeeOptions = employees.data?.items ?? [];

  const byCategory = useMemo(() => {
    const counts = {} as Record<RecognitionCategory, number>;
    for (const key of Object.keys(categoryLabels) as RecognitionCategory[]) counts[key] = 0;
    for (const row of rows) counts[row.category] = (counts[row.category] ?? 0) + 1;
    return counts;
  }, [rows]);

  const totalApproved = recognitions.data?.pagination.totalItems ?? rows.length;
  const topCategory = (Object.keys(byCategory) as RecognitionCategory[]).reduce<RecognitionCategory>(
    (best, key) => (byCategory[key] > byCategory[best] ? key : best),
    'delivery_impact'
  );

  const mostRecognised = useMemo(() => {
    const counts = new Map<string, { name: string; department: string; code: string; count: number }>();
    for (const row of rows) {
      const existing = counts.get(row.recipientEmployeeCode);
      counts.set(row.recipientEmployeeCode, {
        name: row.recipientName,
        department: row.departmentName,
        code: row.recipientEmployeeCode,
        count: (existing?.count ?? 0) + 1,
      });
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [rows]);

  const monthlyMomentum = useMemo(() => {
    const months = new Map<string, number>();
    for (let index = 5; index >= 0; index -= 1) {
      const date = new Date();
      date.setMonth(date.getMonth() - index, 1);
      months.set(date.toLocaleString('en-US', { month: 'short' }), 0);
    }
    for (const row of rows) {
      const label = new Date(row.createdAt).toLocaleString('en-US', { month: 'short' });
      if (months.has(label)) months.set(label, (months.get(label) ?? 0) + 1);
    }
    return Array.from(months.entries()).map(([month, count]) => ({ month, count }));
  }, [rows]);

  const nominate = async () => {
    if (!draft.recipientEmployeeId) {
      setErrors({ recipientEmployeeId: 'Select a recipient.' });
      return;
    }
    setSubmitting(true);
    setErrors({});
    try {
      await api.createRecognition({
        recipientEmployeeId: Number(draft.recipientEmployeeId),
        category: draft.category,
        title: draft.title,
        message: draft.message,
      } satisfies RecognitionInput);
      setNominateOpen(false);
      setDraft(emptyDraft);
      pushToast({ title: 'Recognition published', description: 'It is visible in the approved feed and recorded in the audit log.', tone: 'teal' });
      recognitions.reload();
      if (isAdmin) queue.reload();
    } catch (error) {
      setErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not submit nomination', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const moderate = async (status: 'approved' | 'hidden') => {
    if (!moderating) return;
    setSubmitting(true);
    try {
      await api.moderateRecognition(moderating.id, {
        moderationStatus: status,
        moderationReason: status === 'hidden' ? moderationReason : null,
      });
      pushToast({
        title: status === 'approved' ? 'Recognition approved' : 'Recognition hidden',
        description: `${moderating.recipientName} · ${moderating.title}`,
        tone: 'teal',
      });
      setModerating(null);
      setModerationReason('');
      queue.reload();
      recognitions.reload();
    } catch (error) {
      pushToast({ title: 'Moderation failed', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Contribution & culture"
        title="Recognition hub"
        description="A live feed of approved, specific recognition—with moderation owned by administrators and private detail kept out."
        actions={
          <>
            <Badge tone="teal" dot>Live data</Badge>
            <Button
              variant="secondary"
              onClick={() =>
                pushToast({
                  title: 'Recognition guidelines',
                  description: 'Specific, timely and outcome-based recognition is encouraged. Recognition is published immediately, audited, and can be hidden by an administrator.',
                  tone: 'indigo',
                })
              }
            >
              <ShieldCheck size={13} />
              Guidelines
            </Button>
            {canNominate ? (
              <Button variant="primary" onClick={() => setNominateOpen(true)}>
                <Plus size={14} />
                Nominate someone
              </Button>
            ) : null}
          </>
        }
      />

      {recognitions.loading && !recognitions.data ? (
        <CardsSkeleton />
      ) : recognitions.error && !recognitions.data ? (
        <ErrorBlock error={recognitions.error} onRetry={recognitions.reload} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Approved recognition', value: totalApproved, suffix: '', detail: `${rows.length} in this view`, icon: Award },
              { label: 'Recognised people', value: new Set(rows.map((row) => row.recipientEmployeeCode)).size, suffix: '', detail: 'Distinct recipients', icon: Users },
              { label: 'Top category', value: byCategory[topCategory], suffix: '', detail: categoryLabels[topCategory], icon: TrendingUp },
              { label: 'Departments', value: new Set(rows.map((row) => row.departmentCode)).size, suffix: '', detail: 'Across the workspace', icon: Sparkles },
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

          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={cn('chip', category === 'all' && 'is-active')} onClick={() => setCategory('all')}>
              All recognition
            </button>
            {(Object.keys(categoryLabels) as RecognitionCategory[]).map((item) => (
              <button key={item} type="button" className={cn('chip', category === item && 'is-active')} onClick={() => setCategory(item)}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: categoryColors[item] }} />
                {categoryLabels[item]}
              </button>
            ))}
          </div>

          <div className="grid gap-4 xl:grid-cols-12">
            <Reveal className="xl:col-span-8">
              <Card className="h-full">
                <CardHeader
                  title="Recognition activity"
                  subtitle="Approved contributions, newest first. Flagged and hidden items never appear here."
                  action={<Badge tone="teal" dot>Approved only</Badge>}
                />
                <CardBody>
                  {rows.length === 0 ? (
                    <EmptyState
                      icon={Award}
                      title="No approved recognition yet"
                      description={category === 'all' ? 'Nominate a contribution to start the feed.' : 'Choose another category or nominate a contribution.'}
                    />
                  ) : (
                    <div className="timeline">
                      {rows.map((recognition) => {
                        const isLiked = Boolean(liked[recognition.id]);
                        return (
                          <div key={recognition.id} className="timeline-item">
                            <span className="timeline-dot" style={{ background: categoryColors[recognition.category] }} />
                            <article className="rounded-xl border border-[var(--line)] bg-[var(--surface-raised)]/55 p-3.5 transition-colors hover:border-[var(--line-strong)]">
                              <div className="flex items-start gap-3">
                                <Avatar name={recognition.recipientName} tone={categoryTone[recognition.category]} size="md" />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="text-[0.78rem] font-extrabold text-[var(--ink)]">{recognition.recipientName}</p>
                                    <Badge tone={categoryTone[recognition.category]}>{categoryLabels[recognition.category]}</Badge>
                                    <span className="text-[9px] text-[var(--ink-muted)]">{relativeTime(recognition.createdAt)}</span>
                                  </div>
                                  <div className="mt-1 flex items-center gap-1.5 text-[9px] font-semibold text-[var(--ink-muted)]">
                                    <span className="grid h-3.5 w-3.5 place-items-center rounded-full bg-[var(--surface-muted)] text-[7px] font-extrabold">
                                      {recognition.recipientEmployeeCode.slice(-2)}
                                    </span>
                                    {recognition.departmentName} · nominated by {recognition.nominatorName ?? 'a teammate'}
                                  </div>
                                  <p className="mt-2 text-[0.8rem] font-bold text-[var(--ink-soft)]">{recognition.title}</p>
                                  <div className="mt-1.5 flex gap-2">
                                    <Quote size={12} className="mt-0.5 shrink-0 text-[var(--ink-faint)]" />
                                    <p className="text-[0.75rem] leading-relaxed text-[var(--ink-muted)]">{recognition.message}</p>
                                  </div>
                                  <div className="mt-2.5 flex items-center gap-2">
                                    <button
                                      type="button"
                                      className={cn('chip', isLiked && 'is-active')}
                                      aria-pressed={isLiked}
                                      onClick={() => setLiked((current) => ({ ...current, [recognition.id]: !isLiked }))}
                                    >
                                      <Heart size={10} fill={isLiked ? 'currentColor' : 'none'} />
                                      {isLiked ? 'Appreciated' : 'Appreciate'}
                                    </button>
                                    {recognition.relatedGoalTitle ? (
                                      <Badge tone="neutral">Goal · {recognition.relatedGoalTitle}</Badge>
                                    ) : null}
                                    {recognition.relatedTaskTitle ? (
                                      <Badge tone="neutral">Task · {recognition.relatedTaskTitle}</Badge>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                            </article>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardBody>
              </Card>
            </Reveal>

            <div className="space-y-4 xl:col-span-4">
              <Reveal delay={0.05}>
                <Card>
                  <CardHeader title="Recognition mix" subtitle="Approved contributions by category." />
                  <CardBody>
                    <DonutChart
                      centerLabel="approved"
                      centerValue={String(totalApproved)}
                      segments={(Object.keys(categoryLabels) as RecognitionCategory[]).map((item) => ({
                        name: categoryLabels[item],
                        value: byCategory[item],
                        color: categoryColors[item],
                      }))}
                      size={158}
                    />
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal delay={0.1}>
                <Card>
                  <CardHeader title="Momentum" subtitle="Approved recognitions, last six months." action={<Badge tone="teal">{monthlyMomentum[monthlyMomentum.length - 1]?.count ?? 0} this month</Badge>} />
                  <CardBody>
                    <MiniColumns
                      height={112}
                      items={monthlyMomentum.map((month) => ({
                        label: month.month,
                        value: month.count,
                        color: 'linear-gradient(180deg,#8b5cf6,#4f46e5)',
                      }))}
                    />
                    <p className="mt-2 text-[9px] text-[var(--ink-muted)]">
                      Based on the recognitions loaded in this view.
                    </p>
                  </CardBody>
                </Card>
              </Reveal>

              <Reveal delay={0.15}>
                <Card>
                  <CardHeader title="Most recognised" subtitle="Recipients in this view." />
                  <CardBody className="space-y-2.5">
                    {mostRecognised.length === 0 ? (
                      <p className="text-[9px] text-[var(--ink-muted)]">No recipients yet.</p>
                    ) : (
                      mostRecognised.map((person, index) => (
                        <div key={person.code} className="flex items-center gap-2.5">
                          <span className="numeric w-4 text-[9px] font-extrabold text-[var(--ink-faint)]">{index + 1}</span>
                          <Avatar name={person.name} tone="violet" size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[0.72rem] font-bold text-[var(--ink)]">{person.name}</p>
                            <p className="text-[9px] text-[var(--ink-muted)]">{person.department}</p>
                          </div>
                          <Badge tone="violet">{person.count}</Badge>
                        </div>
                      ))
                    )}
                  </CardBody>
                </Card>
              </Reveal>

              {isAdmin ? (
                <Reveal delay={0.2}>
                  <Card className="border-[var(--amber)]/30 bg-[var(--amber-soft)]/30">
                    <CardHeader
                      title="Moderation queue"
                      subtitle="Flagged recognition awaiting review."
                      action={<Badge tone="amber">{queueRows.length}</Badge>}
                    />
                    <CardBody className="space-y-2">
                      {queue.loading && !queue.data ? (
                        <LoadingBlock label="Loading queue…" />
                      ) : queueRows.length === 0 ? (
                        <p className="text-[9px] text-[var(--ink-muted)]">Nothing awaiting moderation.</p>
                      ) : (
                        queueRows.map((item) => (
                          <div key={item.id} className="rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="truncate text-[0.72rem] font-bold text-[var(--ink)]">{item.title}</p>
                              <Badge tone="amber">{titleCase(item.category)}</Badge>
                            </div>
                            <p className="mt-0.5 text-[9px] text-[var(--ink-muted)]">{item.recipientName} · {relativeTime(item.createdAt)}</p>
                            {item.moderationReason ? (
                              <p className="mt-1 text-[9px] italic text-[var(--ink-muted)]">“{item.moderationReason}”</p>
                            ) : null}
                            <div className="mt-2 flex gap-1.5">
                              <Button
                                variant="soft"
                                size="sm"
                                onClick={() => {
                                  setModerating(item);
                                  setModerationReason('');
                                }}
                              >
                                Review
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </CardBody>
                  </Card>
                </Reveal>
              ) : null}
            </div>
          </div>
        </>
      )}

      <Modal
        open={nominateOpen}
        onClose={() => setNominateOpen(false)}
        title="Nominate a contribution"
        description="Persisted through POST /api/recognitions. Recognition is published immediately, audited, and can be hidden by an administrator."
        maxWidth="36rem"
        footer={
          <>
            <Button variant="secondary" onClick={() => setNominateOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void nominate()}
              disabled={submitting || draft.title.trim().length < 3 || draft.message.trim().length < 5 || !draft.recipientEmployeeId}
            >
              <Plus size={13} />
              {submitting ? 'Submitting…' : 'Submit nomination'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Recipient" hint={errors.recipientEmployeeId}>
              <Select
                value={draft.recipientEmployeeId}
                onChange={(event) => setDraft((current) => ({ ...current, recipientEmployeeId: event.target.value }))}
              >
                <option value="">Select a person…</option>
                {employeeOptions.map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.departmentCode}</option>
                ))}
              </Select>
            </Field>
            <Field label="Category" hint={errors.category}>
              <Select
                value={draft.category}
                onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value as RecognitionCategory }))}
              >
                {(Object.keys(categoryLabels) as RecognitionCategory[]).map((item) => (
                  <option key={item} value={item}>{categoryLabels[item]}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="What did they do?" hint={errors.title}>
            <input
              className="input"
              value={draft.title}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              placeholder="A specific, outcome-led headline"
            />
          </Field>
          <Field label="Why it mattered" hint={errors.message ?? 'At least 5 characters. Avoid private or sensitive detail.'}>
            <textarea
              className="textarea min-h-24"
              maxLength={1500}
              value={draft.message}
              onChange={(event) => setDraft((current) => ({ ...current, message: event.target.value }))}
              placeholder="Describe the impact, the context and the behaviour worth repeating."
            />
          </Field>
          <div className="flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5 text-[9px] text-[var(--ink-muted)]">
            <ShieldCheck size={12} className="shrink-0 text-teal-500" />
            Recognition is created approved and audited. Flagged and hidden recognition never appears in the public feed.
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(moderating)}
        onClose={() => setModerating(null)}
        title="Moderate recognition"
        description={moderating ? `${moderating.recipientName} · ${moderating.title}` : undefined}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModerating(null)} disabled={submitting}>Cancel</Button>
            <Button variant="danger" onClick={() => void moderate('hidden')} disabled={submitting || moderationReason.trim().length < 3}>
              Hide from feed
            </Button>
            <Button variant="primary" onClick={() => void moderate('approved')} disabled={submitting}>
              Approve
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          <p className="text-[0.75rem] leading-relaxed text-[var(--ink-muted)]">{moderating?.message}</p>
          <Field label="Reason for hiding (required to hide)" hint="At least 3 characters. Recorded on the recognition.">
            <textarea
              className="textarea min-h-20"
              maxLength={500}
              value={moderationReason}
              onChange={(event) => setModerationReason(event.target.value)}
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
