import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  UserRound,
} from 'lucide-react';
import { PREVIEW_ROLES, NOTIFICATIONS } from '../../data/preview';
import { api, ROLE_LABELS } from '../../lib/api';
import { cn } from '../../lib/cn';
import { formatNumber } from '../../lib/format';
import type { ModuleDefinition } from '../../lib/navigation';
import { useApp } from '../../providers/AppProvider';
import type { NotificationItem, Role } from '../../types';
import { Avatar, Badge } from '../ui/primitives';

export function Topbar({
  module,
  onOpenSearch,
  onOpenMobileNav,
  onNavigate,
}: {
  module: ModuleDefinition;
  onOpenSearch: () => void;
  onOpenMobileNav: () => void;
  onNavigate: (path: string) => void;
}) {
  const {
    theme,
    toggleTheme,
    role,
    setRole,
    roleLocked,
    user,
    backendStatus,
    refreshSession,
    pushToast,
  } = useApp();
  // Preview notifications are only meaningful without a live session. A signed-in
  // workspace never shows mock activity in this surface.
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const unread = notifications.filter((item) => item.unread).length;

  useEffect(() => {
    setNotifications(backendStatus === 'connected' ? [] : NOTIFICATIONS);
  }, [backendStatus]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (notificationRef.current && !notificationRef.current.contains(target)) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const chooseRole = (nextRole: Role) => {
    setRole(nextRole);
    setProfileOpen(false);
    const label = PREVIEW_ROLES.find((item) => item.role === nextRole)?.label ?? nextRole;
    pushToast({
      title: `Previewing as ${label}`,
      description: 'Navigation and module access now reflect this role. No permissions were changed.',
      tone: 'violet',
    });
  };

  const signOut = async () => {
    setProfileOpen(false);
    if (backendStatus === 'connected') {
      try {
        await api.logout();
        await refreshSession();
        pushToast({ title: 'Signed out', description: 'Your backend session was revoked.', tone: 'success' });
      } catch {
        pushToast({ title: 'Could not sign out', description: 'The session may already have expired.', tone: 'rose' });
      }
      onNavigate('/');
      return;
    }
    pushToast({
      title: 'Preview mode',
      description: 'No backend session is active, so there is nothing to sign out from.',
      tone: 'amber',
    });
    onNavigate('/');
  };

  return (
    <header className="shell-topbar">
      <div className="flex h-[68px] items-center gap-3 px-4 sm:px-6">
        <button
          type="button"
          className="icon-button lg:hidden"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
        >
          <Menu size={17} />
        </button>

        <div className="min-w-0 flex-1">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--ink-muted)]">
            <span className="hidden sm:inline">KARYASETU</span>
            <ChevronRight size={10} className="hidden sm:block opacity-60" aria-hidden="true" />
            <span className="hidden md:inline">{module.group}</span>
            <ChevronRight size={10} className="hidden md:block opacity-60" aria-hidden="true" />
            <span className="truncate font-bold text-[var(--ink-soft)]" aria-current="page">
              {module.label}
            </span>
          </nav>
          <p className="mt-0.5 hidden truncate text-[9px] font-semibold uppercase tracking-[0.11em] text-[var(--ink-faint)] sm:block">
            {module.description}
          </p>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button type="button" className="topbar-search" onClick={onOpenSearch} aria-label="Search KARYASETU">
            <Search size={14} />
            <span className="hidden w-28 text-left lg:block">Search KARYASETU…</span>
            <span className="kbd hidden sm:inline-flex">
              <span className="text-[8px]">⌘</span>K
            </span>
          </button>

          <button
            type="button"
            className="icon-button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
          </button>

          <div className="relative" ref={notificationRef}>
            <button
              type="button"
              className="icon-button relative"
              onClick={() => {
                setNotificationsOpen((current) => !current);
                setProfileOpen(false);
              }}
              aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
              aria-expanded={notificationsOpen}
              aria-haspopup="dialog"
            >
              <Bell size={15} />
              {unread > 0 ? (
                <span className="absolute right-1.5 top-1.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-rose-500 px-0.5 text-[7px] font-extrabold text-white ring-2 ring-[var(--surface-solid)]">
                  {unread}
                </span>
              ) : null}
            </button>
            {notificationsOpen ? (
              <div className="popover" role="dialog" aria-label="Notifications">
                <div className="flex items-center justify-between border-b border-[var(--line)] px-3.5 py-3">
                  <div>
                    <p className="text-[0.78rem] font-extrabold text-[var(--ink)]">Notifications</p>
                    <p className="text-[9px] text-[var(--ink-muted)]">
                      {unread ? `${formatNumber(unread)} unread updates` : 'You are all caught up'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-[9px] font-bold text-[var(--accent)] hover:underline"
                    onClick={() =>
                      setNotifications((current) => current.map((item) => ({ ...item, unread: false })))
                    }
                  >
                    Mark all read
                  </button>
                </div>
                <div className="max-h-80 overflow-y-auto p-1.5">
                  {notifications.length === 0 ? (
                    <p className="px-2 py-6 text-center text-[9px] leading-relaxed text-[var(--ink-muted)]">
                      No notifications yet. Live workspace notifications are not routed to this surface.
                    </p>
                  ) : null}
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="popover-item items-start"
                      onClick={() =>
                        setNotifications((current) =>
                          current.map((notification) =>
                            notification.id === item.id
                              ? { ...notification, unread: false }
                              : notification
                          )
                        )
                      }
                    >
                      <span
                        className={cn(
                          'mt-1 h-1.5 w-1.5 shrink-0 rounded-full',
                          item.unread ? 'bg-[var(--accent)]' : 'bg-transparent'
                        )}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-start justify-between gap-2">
                          <span className="text-[0.7rem] font-bold text-[var(--ink)]">{item.title}</span>
                          <span className="shrink-0 text-[8px] font-semibold text-[var(--ink-muted)]">
                            {item.time}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[9px] leading-relaxed text-[var(--ink-muted)]">
                          {item.detail}
                        </span>
                        <Badge tone={item.tone} className="mt-1.5">
                          {item.category}
                        </Badge>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="border-t border-[var(--line)] p-1.5">
                  <button
                    type="button"
                    className="popover-item justify-center text-[9px] font-bold uppercase tracking-[0.08em] text-[var(--accent)]"
                    onClick={() => {
                      setNotificationsOpen(false);
                      pushToast({
                        title: 'Notification centre',
                        description: 'Full notification routing is planned for a later phase.',
                        tone: 'indigo',
                      });
                    }}
                  >
                    Open notification centre
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="relative" ref={profileRef}>
            <button
              type="button"
              className="flex items-center gap-2 rounded-xl border border-transparent p-1 pr-1.5 transition-colors hover:border-[var(--line)] hover:bg-[var(--surface)]"
              onClick={() => {
                setProfileOpen((current) => !current);
                setNotificationsOpen(false);
              }}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
              aria-label="Open profile menu"
            >
              <Avatar name={user.fullName} tone="indigo" size="sm" />
              <span className="hidden text-left md:block">
                <span className="block max-w-28 truncate text-[0.68rem] font-extrabold text-[var(--ink)]">
                  {user.fullName}
                </span>
                <span className="block text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                  {ROLE_LABELS[role]}
                </span>
              </span>
              <ChevronDown size={11} className="hidden text-[var(--ink-muted)] md:block" />
            </button>

            {profileOpen ? (
              <div className="popover" role="menu" aria-label="Profile menu">
                <div className="flex items-center gap-2.5 border-b border-[var(--line)] px-3.5 py-3">
                  <Avatar name={user.fullName} tone="violet" size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-[0.75rem] font-extrabold text-[var(--ink)]">{user.fullName}</p>
                    <p className="truncate text-[9px] text-[var(--ink-muted)]">{user.email}</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge tone={backendStatus === 'connected' ? 'success' : 'violet'} dot>
                        {backendStatus === 'connected' ? 'API session' : 'Preview profile'}
                      </Badge>
                    </div>
                  </div>
                </div>

                {!roleLocked ? (
                  <div className="border-b border-[var(--line)] p-2">
                    <p className="px-1.5 pb-1 text-[8px] font-extrabold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Preview role
                    </p>
                    {PREVIEW_ROLES.map((item) => (
                      <button
                        key={item.role}
                        type="button"
                        role="menuitemradio"
                        aria-checked={item.role === role}
                        className="popover-item"
                        onClick={() => chooseRole(item.role)}
                      >
                        <UserRound size={13} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-[0.7rem] font-bold">{item.label}</span>
                          <span className="mt-0.5 block text-[8px] leading-snug text-[var(--ink-muted)]">
                            {item.detail}
                          </span>
                        </span>
                        {item.role === role ? <Check size={12} className="text-[var(--accent)]" /> : null}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="border-b border-[var(--line)] px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-[9px] font-semibold text-[var(--ink-muted)]">
                      <ShieldCheck size={12} className="text-emerald-500" />
                      Role is controlled by your backend session.
                    </div>
                  </div>
                )}

                <div className="p-1.5">
                  <button
                    type="button"
                    className="popover-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      onNavigate('/dashboard');
                    }}
                  >
                    <UserRound size={13} />
                    My workforce snapshot
                  </button>
                  <button
                    type="button"
                    className="popover-item"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      pushToast({
                        title: 'Account settings',
                        description: 'Profile editing is read-only in this foundation phase.',
                        tone: 'indigo',
                      });
                    }}
                  >
                    <ShieldCheck size={13} />
                    Account & security
                  </button>
                  <div className="my-1 h-px bg-[var(--line)]" />
                  <button
                    type="button"
                    className="popover-item"
                    role="menuitem"
                    onClick={() => void signOut()}
                  >
                    <LogOut size={13} />
                    {backendStatus === 'connected' ? 'Sign out' : 'Session status'}
                  </button>
                </div>
                <div className="border-t border-[var(--line)] px-3.5 py-2">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between text-[8px] font-bold uppercase tracking-[0.1em] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    onClick={() => {
                      setProfileOpen(false);
                      void refreshSession();
                      pushToast({ title: 'Rechecking API session', tone: 'indigo' });
                    }}
                  >
                    <span>API status · {backendStatus}</span>
                    <span>Refresh</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
