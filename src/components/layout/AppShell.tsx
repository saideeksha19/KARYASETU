import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useSpring } from 'motion/react';
import {
  ArrowRight,
  FlaskConical,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { PREVIEW_NOTICE } from '../../data/preview';
import { cn } from '../../lib/cn';
import {
  canAccess,
  firstAllowedPath,
  getModuleByPath,
  MODULES,
} from '../../lib/navigation';
import { useApp } from '../../providers/AppProvider';
import { Badge, Button, Card, ToastViewport } from '../ui/primitives';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

function AccessGate({
  path,
  onNavigate,
}: {
  path: string;
  onNavigate: (path: string) => void;
}) {
  const { role, setRole, roleLocked, backendStatus, user } = useApp();
  const module = getModuleByPath(path);
  const overview = MODULES[0];

  return (
    <div className="flex min-h-[55vh] items-center justify-center py-8">
      <Card className="relative w-full max-w-lg overflow-hidden p-7 text-center">
        <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-[var(--accent-soft)] blur-2xl" />
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--surface-muted)] text-[var(--accent)]">
          <ShieldAlert size={21} />
        </span>
        <p className="eyebrow mt-5 justify-center">Role-aware access</p>
        <h2 className="mt-2 text-xl font-extrabold tracking-[-0.035em] text-[var(--ink)]">
          {module.label} is restricted
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-[0.78rem] leading-relaxed text-[var(--ink-muted)]">
          The {role} role does not have access to this module. This guard mirrors the
          backend&apos;s RBAC policy; no data was requested.
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Badge tone="neutral">{user.fullName}</Badge>
          <Badge tone={backendStatus === 'connected' ? 'success' : 'violet'}>
            {backendStatus === 'connected' ? 'API session role' : 'Preview role'}
          </Badge>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={() => onNavigate(overview.path)}>
            Return to overview
            <ArrowRight size={13} />
          </Button>
          {!roleLocked ? (
            <Button
              variant="secondary"
              onClick={() => {
                setRole('admin');
                onNavigate('/audit');
              }}
            >
              <Sparkles size={13} />
              View as administrator
            </Button>
          ) : null}
        </div>
      </Card>
    </div>
  );
}

export function AppShell({
  path,
  navigate,
  children,
}: {
  path: string;
  navigate: (path: string) => void;
  children: ReactNode;
}) {
  const {
    role,
    backendStatus,
    demoMode,
    refreshSession,
    pushToast,
    toasts,
  } = useApp();
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 28,
    restDelta: 0.001,
  });
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('karyasetu-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const previousRole = useRef(role);
  const module = getModuleByPath(path);
  const allowed = canAccess(module, role);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'karyasetu-sidebar',
        collapsed ? 'collapsed' : 'expanded'
      );
    } catch {
      // Sidebar preference is best-effort only.
    }
  }, [collapsed]);

  useEffect(() => {
    if (previousRole.current === role) return;
    previousRole.current = role;
    const current = getModuleByPath(path);
    if (!canAccess(current, role)) {
      const destination = firstAllowedPath(role);
      navigate(destination);
      pushToast({
        title: 'Navigation adjusted for this role',
        description: `${current.label} is restricted for the ${role} role.`,
        tone: 'indigo',
      });
    }
  }, [role, path, navigate, pushToast]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((current) => !current);
      }
      if (event.key === 'Escape') {
        setMobileOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="app-canvas">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <motion.div
        className="fixed left-0 top-0 z-[60] h-[2px] w-full origin-left bg-gradient-to-r from-[#101b35] via-[#324e7b] to-[#F2C94C]"
        style={{ scaleX: reduceMotion ? scrollYProgress : smoothProgress }}
        aria-hidden="true"
      />

      <Sidebar
        role={role}
        path={path}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        backendStatus={backendStatus}
        onNavigate={navigate}
        onToggleCollapse={() => setCollapsed((current) => !current)}
        onCloseMobile={() => setMobileOpen(false)}
        onNotify={(title, description) =>
          pushToast({ title, description, tone: 'indigo' })
        }
      />

      {mobileOpen ? (
        <div
          className="sidebar-scrim lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      ) : null}

      <div className={cn('shell-main', collapsed && 'is-collapsed')}>
        <Topbar
          module={module}
          onOpenSearch={() => setCommandOpen(true)}
          onOpenMobileNav={() => setMobileOpen(true)}
          onNavigate={navigate}
        />

        <main id="main-content" className="shell-content" tabIndex={-1}>
          <div className="preview-banner mb-5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--violet-soft)] text-[var(--violet)]">
              <FlaskConical size={12} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="font-extrabold text-[var(--ink)]">
                {backendStatus === 'connected' ? 'API session connected.' : 'Preview data.'}
              </strong>{' '}
              {backendStatus === 'connected'
                ? 'Your backend session is verified and every dashboard module reads live API data. Audit history remains admin-only.'
                : PREVIEW_NOTICE}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[8px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full',
                  backendStatus === 'connected'
                    ? 'bg-emerald-500'
                    : backendStatus === 'checking'
                      ? 'bg-amber-400'
                      : 'bg-slate-400'
                )}
              />
              {backendStatus === 'connected'
                ? 'API live'
                : backendStatus === 'checking'
                  ? 'Checking API'
                  : 'API offline'}
            </span>
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-1.5 py-1 text-[8px] font-bold text-[var(--ink-muted)] transition-colors hover:text-[var(--ink)]"
              onClick={() => void refreshSession()}
            >
              <RefreshCw size={9} />
              Recheck
            </button>
          </div>

          {allowed ? (
            <div key={path} className="page-enter">
              {children}
            </div>
          ) : (
            <AccessGate path={path} onNavigate={navigate} />
          )}

          {demoMode ? (
            <div className="mb-4 rounded-xl border-l-4 border-amber-500 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              <strong className="font-semibold">DEMO MODE:</strong>{' '}
              <span>Data is ephemeral and resets on server restart. Demo accounts: admin@demo.karyasetu / DemoAdmin!2026, manager@demo.karyasetu / DemoManager!2026, employee@demo.karyasetu / DemoEmployee!2026</span>
            </div>
          ) : null}

          <footer className="mt-10 flex flex-col gap-3 border-t border-[var(--line)] pt-5 text-[9px] font-semibold text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-extrabold tracking-[0.16em] text-[var(--ink-soft)]">KARYASETU</span>
              <span className="text-[var(--ink-faint)]">·</span>
              <span>Workforce Intelligence & Talent Growth</span>
              <span className="text-[var(--ink-faint)]">·</span>
              <span>Step 12 complete</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Live data</Badge>
              <span className="text-[var(--ink-faint)]">Backend Steps 1–10 preserved</span>
            </div>
          </footer>
        </main>
      </div>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onNavigate={navigate}
      />
      {toasts.length > 0 ? <ToastViewport /> : null}
    </div>
  );
}
