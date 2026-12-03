import { useState } from 'react';
import {
  ArrowUpRight,
  Copy,
  EyeOff,
  FileClock,
  History,
  LockKeyhole,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { Reveal } from '../components/motion';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Drawer,
  EmptyState,
  PageHeader,
  SearchInput,
  Select,
} from '../components/ui/primitives';
import { ErrorBlock, TableSkeleton } from '../components/ui/dataState';
import { cn } from '../lib/cn';
import { api } from '../lib/api';
import { useApiResource } from '../lib/useApiResource';
import { formatDate, relativeTime, titleCase } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import type { AuditLogEntry } from '../types/api';

const PAGE_SIZE = 20;

const ACTIONS = [
  'create',
  'update',
  'archive',
  'restore',
  'delete',
  'moderate',
  'login',
  'logout',
  'bootstrap',
] as const;

const ENTITIES = [
  'employee',
  'department',
  'skill',
  'department_skill_target',
  'employee_skill',
  'goal',
  'milestone',
  'workload_task',
  'workload_checkin',
  'workload_followup',
  'opportunity',
  'recognition',
  'user',
  'auth',
] as const;

const actionTone: Record<string, 'indigo' | 'violet' | 'teal' | 'amber' | 'rose' | 'neutral'> = {
  create: 'teal',
  update: 'indigo',
  archive: 'rose',
  restore: 'teal',
  delete: 'rose',
  moderate: 'violet',
  login: 'neutral',
  logout: 'neutral',
  bootstrap: 'indigo',
};

export function AuditPage({ navigate }: { navigate: (path: string) => void }) {
  const { role, pushToast } = useApp();
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [action, setAction] = useState('all');
  const [entity, setEntity] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const logs = useApiResource(
    () =>
      api.auditLogs({
        search: searchTerm || undefined,
        action: action === 'all' ? undefined : action,
        entityType: entity === 'all' ? undefined : entity,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        page,
        pageSize: PAGE_SIZE,
      }),
    [searchTerm, action, entity, fromDate, toDate, page],
    { enabled: role === 'admin' }
  );

  if (role !== 'admin') {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <Card className="max-w-md p-8 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-[var(--rose-soft)] text-[var(--rose)]">
            <LockKeyhole size={20} />
          </span>
          <p className="eyebrow mt-4 justify-center">Admin only</p>
          <h1 className="mt-1 text-lg font-extrabold text-[var(--ink)]">Audit history is restricted</h1>
          <p className="mt-2 text-[0.75rem] leading-relaxed text-[var(--ink-muted)]">
            Audit history is append-only and visible only to administrators. This guard mirrors the backend&apos;s RBAC policy.
          </p>
          <Button variant="primary" className="mt-5" onClick={() => navigate('/dashboard')}>Return to overview</Button>
        </Card>
      </div>
    );
  }

  const rows = logs.data?.items ?? [];
  const pagination = logs.data?.pagination;
  const today = new Date().toISOString().slice(0, 10);
  const eventsToday = rows.filter((row) => row.createdAt.slice(0, 10) === today).length;
  const privileged = rows.filter((row) => row.action !== 'login' && row.action !== 'logout').length;

  const resetFilters = () => {
    setSearch('');
    setSearchTerm('');
    setAction('all');
    setEntity('all');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const copyEventId = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(String(selected.id));
      pushToast({ title: 'Event ID copied', description: String(selected.id), tone: 'teal' });
    } catch {
      pushToast({ title: 'Copy unavailable', description: 'Your browser blocked clipboard access.', tone: 'amber' });
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Governance & trust"
        title="Audit history"
        description="An append-only record of privileged actions, read directly from the audit log with sensitive payloads redacted by the backend."
        actions={
          <>
            <Badge tone="rose"><LockKeyhole size={10} /> Admin only</Badge>
            <Badge tone="teal" dot>Live data</Badge>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Events today', value: String(eventsToday), detail: 'On this page', icon: History },
          { label: 'Privileged actions', value: String(privileged), detail: 'Excluding auth events', icon: UserCog },
          { label: 'Total events', value: String(pagination?.totalItems ?? 0), detail: 'Matching current filters', icon: FileClock },
          { label: 'Redaction', value: 'Active', detail: 'Sensitive keys stripped', icon: EyeOff },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                <p className={cn('mt-1.5 font-extrabold tracking-[-0.04em] text-[var(--ink)]', stat.value === 'Active' ? 'text-[1rem]' : 'numeric text-[1.35rem]')}>{stat.value}</p>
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
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-center">
              <div className="min-w-0 flex-1 xl:max-w-sm">
                <SearchInput
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      setSearchTerm(search);
                      setPage(1);
                    }
                  }}
                  placeholder="Search actor, entity or action… (Enter)"
                  aria-label="Search audit events"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Select
                  value={action}
                  onChange={(event) => {
                    setAction(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by action"
                  className="w-36"
                >
                  <option value="all">All actions</option>
                  {ACTIONS.map((item) => (
                    <option key={item} value={item}>{titleCase(item)}</option>
                  ))}
                </Select>
                <Select
                  value={entity}
                  onChange={(event) => {
                    setEntity(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by entity"
                  className="w-44"
                >
                  <option value="all">All entities</option>
                  {ENTITIES.map((item) => (
                    <option key={item} value={item}>{titleCase(item)}</option>
                  ))}
                </Select>
                <input
                  className="input w-36"
                  type="date"
                  value={fromDate}
                  aria-label="From date"
                  onChange={(event) => {
                    setFromDate(event.target.value);
                    setPage(1);
                  }}
                />
                <input
                  className="input w-36"
                  type="date"
                  value={toDate}
                  aria-label="To date"
                  onChange={(event) => {
                    setToDate(event.target.value);
                    setPage(1);
                  }}
                />
                <Button variant="ghost" size="sm" onClick={resetFilters}>Reset</Button>
              </div>
              <div className="flex items-center gap-2 xl:ml-auto">
                <Badge tone="teal" dot>Append-only</Badge>
                <span className="text-[9px] text-[var(--ink-muted)]">{pagination?.totalItems ?? 0} events</span>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      <Reveal>
        <Card className="overflow-hidden">
          {logs.loading && !logs.data ? (
            <TableSkeleton rows={8} />
          ) : logs.error && !logs.data ? (
            <CardBody><ErrorBlock error={logs.error} onRetry={logs.reload} compact /></CardBody>
          ) : rows.length === 0 ? (
            <EmptyState
              icon={FileClock}
              title="No audit events match"
              description="Adjust the filters or clear the search to see the full audit history."
              action={<Button variant="secondary" size="sm" onClick={resetFilters}>Reset filters</Button>}
            />
          ) : (
            <>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>Actor</th>
                      <th>Action</th>
                      <th>Entity</th>
                      <th>Label</th>
                      <th className="text-right">Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((event) => (
                      <tr
                        key={event.id}
                        className="is-clickable"
                        onClick={() => setSelected(event)}
                        tabIndex={0}
                        onKeyDown={(keyboardEvent) => {
                          if (keyboardEvent.key === 'Enter' || keyboardEvent.key === ' ') {
                            keyboardEvent.preventDefault();
                            setSelected(event);
                          }
                        }}
                      >
                        <td className="whitespace-nowrap text-[9px] text-[var(--ink-muted)]">{relativeTime(event.createdAt)}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Avatar
                              name={event.actorName ?? event.actorEmail}
                              tone={event.actorRole === 'admin' ? 'indigo' : event.actorRole === 'manager' ? 'violet' : 'teal'}
                              size="xs"
                            />
                            <div>
                              <p className="font-semibold text-[var(--ink)]">{event.actorName ?? event.actorEmail}</p>
                              <p className="text-[8px] text-[var(--ink-muted)]">{titleCase(event.actorRole)}</p>
                            </div>
                          </div>
                        </td>
                        <td><Badge tone={actionTone[event.action] ?? 'neutral'}>{titleCase(event.action)}</Badge></td>
                        <td><p className="text-[10px] font-semibold text-[var(--ink-soft)]">{titleCase(event.entityType)}</p></td>
                        <td className="max-w-xs text-[10px] leading-relaxed text-[var(--ink-muted)]">{event.entityLabel}</td>
                        <td className="text-right">
                          <ArrowUpRight size={12} className="ml-auto text-[var(--ink-faint)]" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] px-4 py-3">
                <p className="text-[9px] text-[var(--ink-muted)]">
                  {pagination
                    ? `Showing ${(pagination.page - 1) * pagination.pageSize + 1}–${Math.min(pagination.page * pagination.pageSize, pagination.totalItems)} of ${pagination.totalItems}`
                    : 'No data'}
                </p>
                <div className="flex items-center gap-1.5">
                  <Button variant="secondary" size="sm" disabled={!pagination?.hasPrevPage} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</Button>
                  <span className="min-w-8 text-center text-[9px] font-bold text-[var(--ink-muted)]">
                    {pagination?.page ?? 1} / {Math.max(1, pagination?.totalPages ?? 1)}
                  </span>
                  <Button variant="secondary" size="sm" disabled={!pagination?.hasNextPage} onClick={() => setPage((current) => current + 1)}>Next</Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </Reveal>

      <div className="grid gap-3 lg:grid-cols-3">
        {[
          { icon: ShieldCheck, title: 'Safe by default', detail: 'Audit reads sanitize sensitive keys and workload notes before serialization.' },
          { icon: LockKeyhole, title: 'Strictly admin', detail: 'Managers and employees receive a 403 from the backend and a role gate here.' },
          { icon: FileClock, title: 'Immutable record', detail: 'There is no update or delete endpoint for audit history by design.' },
        ].map((item) => (
          <Card key={item.title} className="p-4">
            <div className="flex gap-2.5">
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--surface-muted)] text-[var(--teal)]">
                <item.icon size={14} />
              </span>
              <div>
                <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">{item.title}</p>
                <p className="mt-0.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">{item.detail}</p>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Audit event"
        subtitle={selected ? `${titleCase(selected.entityType)} · ${selected.entityLabel}` : undefined}
        footer={
          <div className="flex items-center justify-between gap-2">
            <Badge tone="teal" dot>Append-only</Badge>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
              <Button variant="primary" onClick={() => void copyEventId()}>
                <Copy size={12} />
                Copy event ID
              </Button>
            </div>
          </div>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <Avatar
                name={selected.actorName ?? selected.actorEmail}
                tone={selected.actorRole === 'admin' ? 'indigo' : 'violet'}
                size="md"
              />
              <div>
                <p className="text-[0.8rem] font-extrabold text-[var(--ink)]">{selected.actorName ?? selected.actorEmail}</p>
                <p className="text-[9px] text-[var(--ink-muted)]">{titleCase(selected.actorRole)} · {relativeTime(selected.createdAt)}</p>
              </div>
              <Badge tone={actionTone[selected.action] ?? 'neutral'} className="ml-auto">{titleCase(selected.action)}</Badge>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                ['Event ID', String(selected.id)],
                ['Entity', titleCase(selected.entityType)],
                ['Recorded', formatDate(selected.createdAt)],
                ['Actor email', selected.actorEmail],
              ].map(([label, value]) => (
                <div key={label} className="card-inset p-2.5">
                  <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">{label}</p>
                  <p className="mt-1 truncate text-[0.7rem] font-semibold text-[var(--ink-soft)]">{value}</p>
                </div>
              ))}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">Change payload</p>
                <Badge tone="rose"><EyeOff size={9} /> Redacted</Badge>
              </div>
              <div className="max-h-72 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-3 font-mono text-[10px] leading-relaxed text-[var(--ink-muted)]">
                <pre className="whitespace-pre-wrap break-all">
                  {selected.changes ? JSON.stringify(selected.changes, null, 2) : 'No change payload recorded.'}
                </pre>
              </div>
              <p className="mt-2 text-[9px] leading-relaxed text-[var(--ink-muted)]">
                Sensitive keys are redacted before serialization, including historical rows created before this interface existed.
              </p>
            </div>

            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5 text-[9px] leading-relaxed text-[var(--ink-muted)]">
              <span className="font-bold text-[var(--ink-soft)]">Entity:</span> {selected.entityLabel}
              <br />
              <span className="font-bold text-[var(--ink-soft)]">Recorded:</span> {relativeTime(selected.createdAt)} · immutable
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
