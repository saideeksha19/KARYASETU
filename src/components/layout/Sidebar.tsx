import { motion } from 'motion/react';
import {
  Building2,
  ChevronsUpDown,
  CircleHelp,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  ShieldAlert,
  X,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import {
  MODULES,
  MODULE_GROUPS,
  canAccess,
  type ModuleDefinition,
} from '../../lib/navigation';
import type { BackendStatus, Role } from '../../types';
import { Brand } from './Brand';

export function Sidebar({
  role,
  path,
  collapsed,
  mobileOpen,
  backendStatus,
  onNavigate,
  onToggleCollapse,
  onCloseMobile,
  onNotify,
}: {
  role: Role;
  path: string;
  collapsed: boolean;
  mobileOpen: boolean;
  backendStatus: BackendStatus;
  onNavigate: (path: string) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onNotify: (title: string, description?: string) => void;
}) {
  const handleModule = (module: ModuleDefinition) => {
    if (!canAccess(module, role)) {
      onNotify(
        `${module.label} is restricted`,
        role === 'employee'
          ? 'Employee accounts can use personal growth, workload and opportunity views. Ask an administrator for directory or audit access.'
          : 'Audit history is restricted to administrators.'
      );
      return;
    }
    onNavigate(module.path);
    onCloseMobile();
  };

  return (
    <aside
      className={cn(
        'shell-sidebar',
        collapsed && 'is-collapsed',
        mobileOpen && 'is-mobile-open'
      )}
      aria-label="Primary navigation"
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 border-b border-[var(--sidebar-line)] px-4 py-4',
          collapsed && 'px-3'
        )}
      >
        <Brand collapsed={collapsed} />
        <button
          type="button"
          className="sidebar-collapse-btn hidden lg:grid"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
        </button>
        <button
          type="button"
          className="sidebar-collapse-btn lg:hidden"
          onClick={onCloseMobile}
          aria-label="Close navigation"
        >
          <X size={14} />
        </button>
      </div>

      <div className={cn('px-3 pt-3', collapsed && 'px-2')}>
        <button
          type="button"
          className={cn(
            'group flex w-full items-center gap-2.5 rounded-xl border border-[var(--sidebar-line)] bg-white/[0.035] p-2 text-left transition-colors hover:bg-white/[0.06]',
            collapsed && 'justify-center p-2'
          )}
          onClick={() =>
            onNotify(
              'Workspace switcher',
              'Multi-workspace support is planned after the current foundation phase.'
            )
          }
          title={collapsed ? 'Karyasetu HQ · Enterprise workspace' : undefined}
        >
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/[0.07] text-indigo-200">
            <Building2 size={13} />
          </span>
          {!collapsed ? (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.7rem] font-bold text-white/90">
                  Karyasetu HQ
                </span>
                <span className="block truncate text-[8.5px] font-semibold uppercase tracking-[0.1em] text-[var(--sidebar-muted)]">
                  Enterprise workspace
                </span>
              </span>
              <ChevronsUpDown size={12} className="text-[var(--sidebar-muted)]" />
            </>
          ) : null}
        </button>
      </div>

      <nav className="sidebar-nav-scroll" aria-label="Modules">
        {MODULE_GROUPS.map((group) => {
          const modules = MODULES.filter((module) => module.group === group);
          if (modules.length === 0) return null;
          return (
            <div key={group}>
              {!collapsed ? <div className="sidebar-group-label">{group}</div> : <div className="h-2" />}
              {modules.map((module) => {
                const active = path === module.path;
                const allowed = canAccess(module, role);
                const Icon = module.icon;
                return (
                  <button
                    key={module.key}
                    type="button"
                    className={cn(
                      'sidebar-link',
                      active && allowed && 'is-active',
                      !allowed && 'is-locked'
                    )}
                    onClick={() => handleModule(module)}
                    aria-current={active && allowed ? 'page' : undefined}
                    aria-disabled={!allowed}
                    title={
                      collapsed || !allowed
                        ? `${module.label}${allowed ? '' : ' · restricted'}`
                        : undefined
                    }
                  >
                    {active && allowed ? (
                      <motion.span
                        layoutId="sidebar-active"
                        className="sidebar-active-bg"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    ) : null}
                    <span className="sidebar-link-icon">
                      <Icon size={15} strokeWidth={1.9} aria-hidden="true" />
                    </span>
                    {!collapsed ? (
                      <>
                        <span className="min-w-0 flex-1 truncate">{module.label}</span>
                        {!allowed ? (
                          <Lock size={11} className="opacity-70" aria-hidden="true" />
                        ) : module.badge ? (
                          <span className="sidebar-link-badge">{module.badge}</span>
                        ) : null}
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {!collapsed ? (
        <div className="sidebar-footer-card">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[9px] font-extrabold uppercase tracking-[0.12em] text-[var(--sidebar-muted)]">
              <ShieldAlert size={11} />
              Data health
            </span>
            <span className="numeric text-[10px] font-extrabold text-emerald-300">Live</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
            <div className="h-full w-[96%] rounded-full bg-gradient-to-r from-indigo-400 to-teal-300" />
          </div>
          <p className="mt-2 text-[8.5px] leading-relaxed text-[var(--sidebar-muted)]">
            Archived records are excluded from analytics. All dashboard figures reflect live API data.
          </p>
          <div className="mt-2.5 flex items-center gap-1.5">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                backendStatus === 'connected'
                  ? 'bg-emerald-400'
                  : backendStatus === 'checking'
                    ? 'bg-amber-300'
                    : 'bg-slate-500'
              )}
            />
            <span className="text-[8px] font-bold uppercase tracking-[0.1em] text-[var(--sidebar-muted)]">
              {backendStatus === 'connected'
                ? 'API session active'
                : backendStatus === 'checking'
                  ? 'Checking API'
                  : 'Preview mode'}
            </span>
          </div>
        </div>
      ) : null}

      <div
        className={cn(
          'flex items-center gap-1 border-t border-[var(--sidebar-line)] p-3',
          collapsed && 'flex-col'
        )}
      >
        <button
          type="button"
          className="sidebar-link !w-auto flex-1 !justify-center !px-2"
          onClick={() => onNotify('Help centre', 'Guides and keyboard shortcuts arrive in a later phase.')}
          title="Help centre"
        >
          <CircleHelp size={15} />
          {!collapsed ? <span className="flex-1 text-left">Help</span> : null}
        </button>
        <button
          type="button"
          className="sidebar-link !w-auto flex-1 !justify-center !px-2"
          onClick={() => onNotify('Workspace settings', 'Settings are read-only in this frontend foundation.')}
          title="Workspace settings"
        >
          <Settings2 size={15} />
          {!collapsed ? <span className="flex-1 text-left">Settings</span> : null}
        </button>
      </div>
    </aside>
  );
}
