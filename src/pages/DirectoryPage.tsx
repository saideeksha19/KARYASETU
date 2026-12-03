import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Download,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  SearchX,
  Trash2,
  UserX,
  UsersRound,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  apiErrorMessage,
  apiFieldErrors,
  downloadCsv,
  useApiResource,
} from '../lib/useApiResource';
import { cn } from '../lib/cn';
import { formatDate, formatNumber, relativeTime } from '../lib/format';
import { useApp } from '../providers/AppProvider';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  Drawer,
  Field,
  Modal,
  PageHeader,
  Progress,
  SearchInput,
  Segmented,
  Select,
} from '../components/ui/primitives';
import { ErrorBlock, TableSkeleton } from '../components/ui/dataState';
import type { Tone } from '../types';
import type {
  DepartmentSummary,
  EmployeeListItem,
  EmployeeProfileResponse,
  EmploymentStatus,
} from '../types/api';

type StatusFilter = 'all' | 'active' | 'on_leave' | 'archived';
type ViewMode = 'table' | 'grid';

const PAGE_SIZE = 10;
const tones: Tone[] = ['indigo', 'violet', 'teal', 'amber', 'rose'];
const toneFor = (id: number) => tones[id % tones.length];

interface EmployeeForm {
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  departmentId: string;
  designation: string;
  joiningDate: string;
  employmentStatus: EmploymentStatus;
  weeklyCapacityHours: string;
  bio: string;
}

const emptyForm = (departments: DepartmentSummary[]): EmployeeForm => ({
  employeeCode: '',
  fullName: '',
  email: '',
  phone: '',
  location: '',
  departmentId: departments[0] ? String(departments[0].id) : '',
  designation: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  employmentStatus: 'active',
  weeklyCapacityHours: '40',
  bio: '',
});

export function DirectoryPage({ navigate }: { navigate: (path: string) => void }) {
  const { user, pushToast } = useApp();
  const isAdmin = user?.role === 'admin';
  const canEdit = user?.role === 'admin' || user?.role === 'manager';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<'employeeCode' | 'fullName' | 'joiningDate' | 'designation'>('employeeCode');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [view, setView] = useState<ViewMode>('table');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<EmployeeListItem | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<EmployeeListItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EmployeeListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EmployeeListItem | null>(null);
  const [archiveReason, setArchiveReason] = useState('');
  const [deleteCode, setDeleteCode] = useState('');
  const [form, setForm] = useState<EmployeeForm>(emptyForm([]));
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const departments = useApiResource(() => api.departments(), []);
  const directory = useApiResource(
    () =>
      api.employees({
        search: search || undefined,
        departmentId: departmentId === 'all' ? undefined : Number(departmentId),
        status,
        sortBy,
        sortOrder,
        page,
        pageSize: PAGE_SIZE,
      }),
    [search, departmentId, status, sortBy, sortOrder, page]
  );
  const stats = useApiResource(() => api.overview(), [user?.role]);
  const profile = useApiResource(
    () => api.employeeProfile(selected!.id),
    [selected?.id],
    { enabled: Boolean(selected) }
  );

  const departmentOptions = departments.data?.items ?? [];
  const rows = directory.data?.items ?? [];
  const pagination = directory.data?.pagination;
  const totalPages = pagination?.totalPages ?? 1;

  const openCreate = () => {
    setForm(emptyForm(departmentOptions));
    setFieldErrors({});
    setAddOpen(true);
  };

  const openEdit = (employee: EmployeeListItem) => {
    setForm({
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      email: employee.email,
      phone: employee.phone,
      location: employee.location,
      departmentId: String(employee.departmentId),
      designation: employee.designation,
      joiningDate: employee.joiningDate,
      employmentStatus: employee.employmentStatus,
      weeklyCapacityHours: String(employee.weeklyCapacityHours),
      bio: '',
    });
    setFieldErrors({});
    setEditing(employee);
  };

  const refresh = () => {
    directory.reload();
    stats.reload();
    if (selected) profile.reload();
  };

  const submitCreate = async () => {
    setSubmitting(true);
    setFieldErrors({});
    try {
      await api.createEmployee({
        employeeCode: form.employeeCode.trim() || undefined,
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        location: form.location,
        departmentId: Number(form.departmentId),
        designation: form.designation,
        joiningDate: form.joiningDate,
        employmentStatus: form.employmentStatus,
        weeklyCapacityHours: Number(form.weeklyCapacityHours),
        bio: form.bio,
      });
      setAddOpen(false);
      pushToast({ title: 'Employee created', description: `${form.fullName} is now in the directory.`, tone: 'teal' });
      refresh();
    } catch (error) {
      setFieldErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not create employee', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitEdit = async () => {
    if (!editing) return;
    setSubmitting(true);
    setFieldErrors({});
    try {
      await api.updateEmployee(editing.id, {
        fullName: form.fullName,
        email: form.email,
        phone: form.phone,
        location: form.location,
        departmentId: Number(form.departmentId),
        designation: form.designation,
        joiningDate: form.joiningDate,
        employmentStatus: form.employmentStatus,
        weeklyCapacityHours: Number(form.weeklyCapacityHours),
        ...(form.bio ? { bio: form.bio } : {}),
      });
      setEditing(null);
      pushToast({ title: 'Employee updated', description: 'Changes were saved and audited.', tone: 'teal' });
      refresh();
    } catch (error) {
      setFieldErrors(apiFieldErrors(error));
      pushToast({ title: 'Could not update employee', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitArchive = async () => {
    if (!archiveTarget) return;
    setSubmitting(true);
    try {
      await api.archiveEmployee(archiveTarget.id, archiveReason);
      setArchiveTarget(null);
      setArchiveReason('');
      pushToast({ title: 'Employee archived', description: 'The record is excluded from active analytics.', tone: 'teal' });
      refresh();
    } catch (error) {
      pushToast({ title: 'Could not archive employee', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitRestore = async (employee: EmployeeListItem) => {
    setSubmitting(true);
    try {
      await api.restoreEmployee(employee.id);
      pushToast({ title: 'Employee restored', description: `${employee.fullName} is active again.`, tone: 'teal' });
      refresh();
    } catch (error) {
      pushToast({ title: 'Could not restore employee', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const submitDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await api.deleteEmployee(deleteTarget.id, deleteCode);
      setDeleteTarget(null);
      setDeleteCode('');
      setSelected(null);
      pushToast({ title: 'Employee permanently deleted', description: 'The audit trail is preserved.', tone: 'teal' });
      refresh();
    } catch (error) {
      pushToast({ title: 'Could not delete employee', description: apiErrorMessage(error), tone: 'rose' });
    } finally {
      setSubmitting(false);
    }
  };

  const exportDirectory = () => {
    downloadCsv('karyasetu-directory.csv', [
      ['Employee', 'Code', 'Email', 'Department', 'Title', 'Status', 'Capacity hours', 'Joined'],
      ...rows.map((employee) => [
        employee.fullName,
        employee.employeeCode,
        employee.email,
        employee.departmentName,
        employee.designation,
        employee.archivedAt ? 'archived' : employee.employmentStatus,
        employee.weeklyCapacityHours,
        employee.joiningDate,
      ]),
    ]);
    pushToast({ title: 'Directory exported', description: `${rows.length} current rows written to CSV.`, tone: 'teal' });
  };

  const workforce = stats.data?.workforce;
  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setDepartmentId('all');
    setStatus('all');
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="People & organisation"
        title="Employee directory"
        description="Live employee records, roles, capacity and department context. Archived employees are excluded unless you filter for them."
        actions={
          <>
            <Button variant="secondary" onClick={exportDirectory}>
              <Download size={13} />
              Export
            </Button>
            {isAdmin ? (
              <Button variant="primary" onClick={openCreate}>
                <Plus size={14} />
                Add employee
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: 'Total workforce',
            value: workforce ? formatNumber(workforce.totalWorkforceCount) : '—',
            detail: workforce ? `${workforce.totalActiveEmployees} active · ${workforce.totalOnLeaveEmployees} on leave` : 'Loading totals…',
            icon: UsersRound,
          },
          {
            label: 'Departments',
            value: departmentOptions.length ? String(departmentOptions.length) : '—',
            detail: 'Operational departments',
            icon: Building2,
          },
          {
            label: 'Directory results',
            value: pagination ? formatNumber(pagination.totalItems) : '—',
            detail: 'Matching the current filters',
            icon: ArrowUpRight,
          },
          {
            label: 'New hires',
            value: workforce ? String(workforce.recentAdditions.totalCount) : '—',
            detail: 'Joined in the last 30 days',
            icon: Plus,
          },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">{stat.label}</p>
                <p className="mt-1.5 numeric text-[1.35rem] font-extrabold tracking-[-0.04em] text-[var(--ink)]">{stat.value}</p>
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
            <div className="min-w-0 flex-1 xl:max-w-xs">
              <SearchInput
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="Search people, roles or codes…"
                aria-label="Search employees"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={departmentId}
                onChange={(event) => {
                  setDepartmentId(event.target.value);
                  setPage(1);
                }}
                aria-label="Filter by department"
                className="w-44"
              >
                <option value="all">All departments</option>
                {departmentOptions.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </Select>
              <Segmented
                ariaLabel="Filter by status"
                value={status}
                onChange={(value) => {
                  setStatus(value);
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'active', label: 'Active' },
                  { value: 'on_leave', label: 'On leave' },
                  { value: 'archived', label: 'Archived' },
                ]}
              />
              <Select
                value={`${sortBy}:${sortOrder}`}
                onChange={(event) => {
                  const [nextSort, nextOrder] = event.target.value.split(':');
                  setSortBy(nextSort as typeof sortBy);
                  setSortOrder(nextOrder as 'asc' | 'desc');
                  setPage(1);
                }}
                aria-label="Sort employees"
                className="w-40"
              >
                <option value="employeeCode:asc">Code A–Z</option>
                <option value="fullName:asc">Name A–Z</option>
                <option value="fullName:desc">Name Z–A</option>
                <option value="joiningDate:desc">Newest joiners</option>
                <option value="designation:asc">Role A–Z</option>
              </Select>
            </div>
            <div className="flex items-center gap-2 xl:ml-auto">
              <span className="text-[9px] font-semibold text-[var(--ink-muted)]">
                {pagination ? `${formatNumber(pagination.totalItems)} employees` : 'Loading…'}
              </span>
              <div className="segmented" role="group" aria-label="Directory view">
                <button
                  type="button"
                  className={cn('segmented-item', view === 'table' && 'is-active')}
                  onClick={() => setView('table')}
                  aria-label="Table view"
                  aria-pressed={view === 'table'}
                >
                  <List size={13} />
                </button>
                <button
                  type="button"
                  className={cn('segmented-item', view === 'grid' && 'is-active')}
                  onClick={() => setView('grid')}
                  aria-label="Grid view"
                  aria-pressed={view === 'grid'}
                >
                  <LayoutGrid size={13} />
                </button>
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {directory.loading && !directory.data ? (
        <Card><TableSkeleton rows={8} /></Card>
      ) : directory.error && !directory.data ? (
        <ErrorBlock error={directory.error} onRetry={directory.reload} />
      ) : rows.length === 0 ? (
        <Card className="p-10 text-center">
          <span className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--ink-muted)]">
            <SearchX size={19} />
          </span>
          <p className="mt-3 text-sm font-bold text-[var(--ink)]">No people match those filters</p>
          <p className="mt-1 text-[0.72rem] text-[var(--ink-muted)]">
            Try clearing the search or choosing a different department.
          </p>
          <Button variant="secondary" className="mt-4" onClick={clearFilters}>
            Clear filters
          </Button>
        </Card>
      ) : view === 'table' ? (
        <Card className="hidden overflow-hidden md:block">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Department</th>
                  <th>Role</th>
                  <th>Joined</th>
                  <th>Capacity</th>
                  <th>Status</th>
                  <th className="text-right">Profile</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((employee) => (
                  <tr
                    key={employee.id}
                    className="is-clickable"
                    onClick={() => setSelected(employee)}
                    tabIndex={0}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelected(employee);
                      }
                    }}
                  >
                    <td>
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={employee.fullName}
                          tone={toneFor(employee.id)}
                          size="sm"
                          status={employee.employmentStatus}
                        />
                        <div className="min-w-0">
                          <p className="truncate font-bold text-[var(--ink)]">{employee.fullName}</p>
                          <p className="truncate text-[9px] text-[var(--ink-muted)]">{employee.email}</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <Badge tone="neutral">{employee.departmentCode}</Badge>
                      <span className="ml-1.5">{employee.departmentName}</span>
                    </td>
                    <td>{employee.designation}</td>
                    <td className="whitespace-nowrap">{formatDate(employee.joiningDate)}</td>
                    <td className="numeric">{employee.weeklyCapacityHours}h</td>
                    <td>
                      <Badge tone={employee.archivedAt ? 'neutral' : employee.employmentStatus === 'active' ? 'success' : 'amber'} dot>
                        {employee.archivedAt ? 'Archived' : employee.employmentStatus === 'active' ? 'Active' : 'On leave'}
                      </Badge>
                    </td>
                    <td className="text-right">
                      <ArrowUpRight size={13} className="ml-auto text-[var(--ink-faint)]" />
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
                : null}
            </p>
            <Pagination page={pagination?.page ?? 1} totalPages={totalPages} onChange={setPage} />
          </div>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((employee) => (
            <button
              key={employee.id}
              type="button"
              className="card card-hover p-4 text-left"
              onClick={() => setSelected(employee)}
            >
              <div className="flex items-start gap-3">
                <Avatar name={employee.fullName} tone={toneFor(employee.id)} size="md" status={employee.employmentStatus} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[0.8rem] font-extrabold text-[var(--ink)]">{employee.fullName}</p>
                  <p className="truncate text-[9px] text-[var(--ink-muted)]">{employee.designation}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <Badge tone="neutral">{employee.departmentCode}</Badge>
                    <Badge tone={employee.archivedAt ? 'neutral' : employee.employmentStatus === 'active' ? 'success' : 'amber'} dot>
                      {employee.archivedAt ? 'Archived' : employee.employmentStatus === 'active' ? 'Active' : 'On leave'}
                    </Badge>
                  </div>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-3 text-[9px]">
                <span className="flex items-center gap-1 truncate text-[var(--ink-muted)]">
                  <MapPin size={10} /> {employee.location || 'Unspecified'}
                </span>
                <span className="flex items-center gap-1 truncate text-[var(--ink-muted)]">
                  <Mail size={10} /> {employee.employeeCode}
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between text-[9px]">
                <span className="text-[var(--ink-muted)]">Weekly capacity</span>
                <span className="font-bold text-[var(--ink-soft)]">{employee.weeklyCapacityHours}h</span>
              </div>
            </button>
          ))}
          <div className="sm:col-span-2 xl:col-span-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[9px] text-[var(--ink-muted)]">Page {pagination?.page ?? 1} of {totalPages}</p>
              <Pagination page={pagination?.page ?? 1} totalPages={totalPages} onChange={setPage} />
            </div>
          </div>
        </div>
      )}

      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-[9px] text-[var(--ink-muted)]">
          <Badge tone="teal" dot>Live directory</Badge>
          <span>Active and on-leave employees are listed by default. Archived records remain available for governance.</span>
          <Badge tone="neutral" className="ml-auto">Server-side pagination</Badge>
        </div>
      </Card>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.fullName ?? 'Employee'}
        subtitle={selected ? `${selected.designation} · ${selected.departmentName}` : undefined}
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                {canEdit ? (
                  <Button variant="secondary" size="sm" onClick={() => openEdit(selected)}>
                    <Pencil size={11} /> Edit
                  </Button>
                ) : null}
                {isAdmin && !selected.archivedAt ? (
                  <Button variant="secondary" size="sm" onClick={() => setArchiveTarget(selected)}>
                    <UserX size={11} /> Archive
                  </Button>
                ) : null}
                {isAdmin && selected.archivedAt ? (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => void submitRestore(selected)} disabled={submitting}>
                      <RotateCcw size={11} /> Restore
                    </Button>
                    <Button variant="danger" size="sm" onClick={() => setDeleteTarget(selected)}>
                      <Trash2 size={11} /> Delete
                    </Button>
                  </>
                ) : null}
              </div>
              <Button variant="ghost" size="sm" onClick={() => navigate('/growth')}>
                Growth plans
                <ArrowUpRight size={11} />
              </Button>
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <Avatar name={selected.fullName} tone={toneFor(selected.id)} size="lg" status={selected.employmentStatus} />
              <div>
                <p className="text-[0.9rem] font-extrabold text-[var(--ink)]">{selected.fullName}</p>
                <p className="text-[0.72rem] text-[var(--ink-muted)]">{selected.designation}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{selected.employeeCode}</Badge>
                  <Badge tone={selected.archivedAt ? 'neutral' : selected.employmentStatus === 'active' ? 'success' : 'amber'} dot>
                    {selected.archivedAt ? 'Archived' : selected.employmentStatus === 'active' ? 'Active' : 'On leave'}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Department', value: selected.departmentName },
                { label: 'Location', value: selected.location || '—' },
                { label: 'Email', value: selected.email },
                { label: 'Joined', value: formatDate(selected.joiningDate) },
                { label: 'Phone', value: selected.phone || '—' },
                { label: 'Weekly capacity', value: `${selected.weeklyCapacityHours}h` },
              ].map((item) => (
                <div key={item.label} className="card-inset p-2.5">
                  <p className="text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">{item.label}</p>
                  <p className="mt-1 truncate text-[0.72rem] font-semibold text-[var(--ink-soft)]">{item.value}</p>
                </div>
              ))}
            </div>

            {profile.loading && !profile.data ? (
              <TableSkeleton rows={4} />
            ) : profile.error ? (
              <ErrorBlock error={profile.error} onRetry={profile.reload} compact />
            ) : profile.data ? (
              <ProfileDetails profile={profile.data.profile} />
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add employee"
        description="Creates a real employee record. Employee codes are generated by the backend unless supplied."
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)} disabled={submitting}>Cancel</Button>
            <Button
              variant="primary"
              onClick={() => void submitCreate()}
              disabled={submitting || !form.fullName.trim() || !form.email.trim() || !form.designation.trim() || !form.departmentId}
            >
              <Plus size={13} />
              {submitting ? 'Creating…' : 'Create employee'}
            </Button>
          </>
        }
      >
        <EmployeeFormFields
          form={form}
          departments={departmentOptions}
          errors={fieldErrors}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
          includeCode
        />
      </Modal>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title="Edit employee"
        description="Updates are validated and audited by the backend."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={submitting}>Cancel</Button>
            <Button variant="primary" onClick={() => void submitEdit()} disabled={submitting}>
              <Pencil size={12} />
              {submitting ? 'Saving…' : 'Save changes'}
            </Button>
          </>
        }
      >
        <EmployeeFormFields
          form={form}
          departments={departmentOptions}
          errors={fieldErrors}
          onChange={(patch) => setForm((current) => ({ ...current, ...patch }))}
        />
      </Modal>

      <Modal
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        title="Archive employee"
        description="Archived employees are excluded from active directory and analytics but remain available for governance."
        footer={
          <>
            <Button variant="secondary" onClick={() => setArchiveTarget(null)} disabled={submitting}>Cancel</Button>
            <Button variant="danger" onClick={() => void submitArchive()} disabled={submitting}>
              {submitting ? 'Archiving…' : 'Archive employee'}
            </Button>
          </>
        }
      >
        <Field label="Reason (optional)" hint="Recorded in the append-only audit history.">
          <textarea
            className="textarea min-h-20"
            value={archiveReason}
            maxLength={300}
            onChange={(event) => setArchiveReason(event.target.value)}
            placeholder="Why is this record being archived?"
          />
        </Field>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Permanently delete employee"
        description="This cannot be undone. Type the exact employee code to confirm; the audit history is preserved."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteTarget(null)} disabled={submitting}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => void submitDelete()}
              disabled={submitting || deleteCode.trim().toUpperCase() !== deleteTarget?.employeeCode}
            >
              <Trash2 size={12} />
              {submitting ? 'Deleting…' : 'Delete permanently'}
            </Button>
          </>
        }
      >
        <Field label={`Confirm code ${deleteTarget?.employeeCode ?? ''}`}>
          <input
            className="input"
            value={deleteCode}
            onChange={(event) => setDeleteCode(event.target.value)}
            placeholder={deleteTarget?.employeeCode}
          />
        </Field>
      </Modal>
    </div>
  );
}

function ProfileDetails({ profile }: { profile: EmployeeProfileResponse }) {
  return (
    <div className="space-y-5">
      {profile.overview.bio ? (
        <div>
          <p className="mb-1 text-[0.72rem] font-extrabold text-[var(--ink)]">About</p>
          <p className="text-[0.72rem] leading-relaxed text-[var(--ink-muted)]">{profile.overview.bio}</p>
        </div>
      ) : null}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">Skills</p>
          <Badge tone="neutral">{profile.skillsAndGaps.skills.length}</Badge>
        </div>
        {profile.skillsAndGaps.skills.length === 0 ? (
          <p className="text-[9px] text-[var(--ink-muted)]">No skills recorded yet.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {profile.skillsAndGaps.skills.map((skill) => (
              <span key={skill.id} className="chip">
                {skill.skillName} · {skill.proficiencyLevel}/5
              </span>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">Active growth goals</p>
          <Badge tone="neutral">{profile.growthAndMilestones.goals.length}</Badge>
        </div>
        {profile.growthAndMilestones.goals.length === 0 ? (
          <p className="text-[9px] text-[var(--ink-muted)]">No development goals recorded.</p>
        ) : (
          <div className="space-y-2">
            {profile.growthAndMilestones.goals.slice(0, 4).map((goal) => (
              <div key={goal.id} className="card-inset p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[0.7rem] font-bold text-[var(--ink-soft)]">{goal.title}</p>
                  <span className="numeric text-[9px] font-bold text-[var(--ink-muted)]">{goal.progressPct}%</span>
                </div>
                <div className="mt-1.5"><Progress value={goal.progressPct} /></div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-[0.72rem] font-extrabold text-[var(--ink)]">Workload</p>
          <Badge tone={profile.workloadAndPulse.activeAssignedHours > profile.workloadAndPulse.weeklyCapacityHours ? 'rose' : 'teal'}>
            {profile.workloadAndPulse.activeAssignedHours}h assigned
          </Badge>
        </div>
        <Progress
          value={(profile.workloadAndPulse.activeAssignedHours / Math.max(1, profile.workloadAndPulse.weeklyCapacityHours)) * 100}
          tone={profile.workloadAndPulse.activeAssignedHours > profile.workloadAndPulse.weeklyCapacityHours ? 'rose' : 'teal'}
        />
        <p className="mt-1.5 text-[9px] text-[var(--ink-muted)]">
          {profile.workloadAndPulse.activeAssignedHours}h of {profile.workloadAndPulse.weeklyCapacityHours}h weekly capacity · {profile.workloadAndPulse.tasks.length} tasks
        </p>
      </div>

      {profile.achievementsAndAudit.recognitions.length > 0 ? (
        <div>
          <p className="mb-2 text-[0.72rem] font-extrabold text-[var(--ink)]">Recognition</p>
          <div className="space-y-2">
            {profile.achievementsAndAudit.recognitions.slice(0, 3).map((item) => (
              <div key={item.id} className="rounded-lg border border-[var(--line)] bg-[var(--surface-muted)] p-2.5">
                <p className="text-[0.7rem] font-bold text-[var(--ink-soft)]">{item.title}</p>
                <p className="mt-0.5 text-[9px] text-[var(--ink-muted)]">
                  {item.nominatorName ? `Nominated by ${item.nominatorName}` : 'Recorded'} · {relativeTime(item.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function EmployeeFormFields({
  form,
  departments,
  errors,
  onChange,
  includeCode = false,
}: {
  form: EmployeeForm;
  departments: DepartmentSummary[];
  errors: Record<string, string>;
  onChange: (patch: Partial<EmployeeForm>) => void;
  includeCode?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {includeCode ? (
        <div className="sm:col-span-2">
          <Field label="Employee code (optional)" hint={errors.employeeCode ?? 'Format KS-1234; generated when omitted.'}>
            <input
              className="input"
              value={form.employeeCode}
              onChange={(event) => onChange({ employeeCode: event.target.value })}
              placeholder="KS-1021"
            />
          </Field>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <Field label="Full name" hint={errors.fullName}>
          <input
            className="input"
            value={form.fullName}
            onChange={(event) => onChange({ fullName: event.target.value })}
            placeholder="e.g. Ananya Sharma"
          />
        </Field>
      </div>
      <Field label="Work email" hint={errors.email}>
        <input
          className="input"
          type="email"
          value={form.email}
          onChange={(event) => onChange({ email: event.target.value })}
          placeholder="name@karyasetu.com"
        />
      </Field>
      <Field label="Phone" hint={errors.phone}>
        <input
          className="input"
          value={form.phone}
          onChange={(event) => onChange({ phone: event.target.value })}
          placeholder="+91 …"
        />
      </Field>
      <Field label="Department" hint={errors.departmentId}>
        <Select value={form.departmentId} onChange={(event) => onChange({ departmentId: event.target.value })}>
          {departments.map((item) => (
            <option key={item.id} value={item.id}>{item.name}</option>
          ))}
        </Select>
      </Field>
      <Field label="Role title" hint={errors.designation}>
        <input
          className="input"
          value={form.designation}
          onChange={(event) => onChange({ designation: event.target.value })}
          placeholder="e.g. Senior Product Designer"
        />
      </Field>
      <Field label="Location" hint={errors.location}>
        <input
          className="input"
          value={form.location}
          onChange={(event) => onChange({ location: event.target.value })}
          placeholder="Bengaluru"
        />
      </Field>
      <Field label="Joining date" hint={errors.joiningDate}>
        <input
          className="input"
          type="date"
          value={form.joiningDate}
          onChange={(event) => onChange({ joiningDate: event.target.value })}
        />
      </Field>
      <Field label="Employment status" hint={errors.employmentStatus}>
        <Select
          value={form.employmentStatus}
          onChange={(event) => onChange({ employmentStatus: event.target.value as EmploymentStatus })}
        >
          <option value="active">Active</option>
          <option value="on_leave">On leave</option>
        </Select>
      </Field>
      <Field label="Weekly capacity hours" hint={errors.weeklyCapacityHours ?? '1–80 hours.'}>
        <input
          className="input"
          type="number"
          min={1}
          max={80}
          value={form.weeklyCapacityHours}
          onChange={(event) => onChange({ weeklyCapacityHours: event.target.value })}
        />
      </Field>
      <div className="sm:col-span-2">
        <Field label="Bio (optional)" hint={errors.bio}>
          <textarea
            className="textarea min-h-20"
            value={form.bio}
            maxLength={1000}
            onChange={(event) => onChange({ bio: event.target.value })}
            placeholder="Short context about the role and focus."
          />
        </Field>
      </div>
    </div>
  );
}

function Pagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="min-w-8 text-center text-[9px] font-bold text-[var(--ink-muted)]">
        {page} / {totalPages}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </div>
  );
}
