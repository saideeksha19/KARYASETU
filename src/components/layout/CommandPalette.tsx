import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  CornerDownLeft,
  Lock,
  Moon,
  Search,
  Sun,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { PREVIEW_ROLES } from '../../data/preview';
import { cn } from '../../lib/cn';
import { canAccess, MODULES } from '../../lib/navigation';
import { useApp } from '../../providers/AppProvider';
import type { Role } from '../../types';

interface PaletteItem {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  group: 'Navigate' | 'Actions';
  keywords: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  const {
    role,
    setRole,
    roleLocked,
    theme,
    toggleTheme,
    pushToast,
  } = useApp();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const previous = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const navigation: PaletteItem[] = MODULES.filter((module) =>
      canAccess(module, role)
    ).map((module) => ({
      id: `nav-${module.key}`,
      label: module.label,
      description: module.description,
      icon: module.icon,
      group: 'Navigate',
      keywords: `${module.label} ${module.group} ${module.description} ${module.key}`,
      onSelect: () => {
        onNavigate(module.path);
        onClose();
      },
    }));

    const actions: PaletteItem[] = [
      {
        id: 'action-theme',
        label: theme === 'light' ? 'Switch to dark appearance' : 'Switch to light appearance',
        description: 'Toggle the KARYASETU surface palette.',
        icon: theme === 'light' ? Moon : Sun,
        group: 'Actions',
        keywords: 'theme dark light appearance',
        onSelect: () => {
          toggleTheme();
          pushToast({ title: 'Appearance updated', tone: 'indigo' });
          onClose();
        },
      },
    ];

    if (!roleLocked) {
      for (const preview of PREVIEW_ROLES) {
        if (preview.role === role) continue;
        actions.push({
          id: `role-${preview.role}`,
          label: `Preview as ${preview.label}`,
          description: preview.detail,
          icon: preview.role === 'admin' ? Lock : UserRound,
          group: 'Actions',
          keywords: `role preview ${preview.role} ${preview.label} permissions`,
          onSelect: () => {
            setRole(preview.role as Role);
            pushToast({
              title: `Previewing as ${preview.label}`,
              description: 'Navigation updates to match this role. No real permissions change.',
              tone: 'violet',
            });
            onClose();
          },
        });
      }
    }

    return [...navigation, ...actions];
  }, [role, roleLocked, theme, toggleTheme, setRole, onNavigate, onClose, pushToast]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) => item.keywords.toLowerCase().includes(term));
  }, [items, query]);

  useEffect(() => {
    setActiveIndex((current) => Math.min(current, Math.max(0, filtered.length - 1)));
  }, [filtered.length]);

  const groups = ['Navigate', 'Actions'] as const;

  const run = (item: PaletteItem | undefined) => {
    if (!item) return;
    item.onSelect();
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((current) => (filtered.length ? (current + 1) % filtered.length : 0));
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((current) =>
        filtered.length ? (current - 1 + filtered.length) % filtered.length : 0
      );
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      run(filtered[activeIndex]);
      return;
    }
    if (event.key === 'Tab' && dialogRef.current) {
      const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
        'input, button:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="overlay !items-start pt-[8vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.16 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={dialogRef}
            className="command-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            onKeyDown={onKeyDown}
            initial={reduceMotion ? false : { opacity: 0, y: -8, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-center gap-2 border-b border-[var(--line)] px-4">
              <Search size={17} className="text-[var(--ink-muted)]" aria-hidden="true" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                className="command-input"
                placeholder="Search modules, actions and people…"
                aria-label="Search commands"
                autoComplete="off"
                spellCheck={false}
              />
              <span className="kbd shrink-0">Esc</span>
            </div>

            <div className="max-h-[55vh] overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-[0.8rem] font-bold text-[var(--ink)]">No results</p>
                  <p className="mt-1 text-[0.7rem] text-[var(--ink-muted)]">
                    Try “skills”, “workload”, “theme” or “employee”.
                  </p>
                </div>
              ) : (
                groups.map((group) => {
                  const groupItems = filtered.filter((item) => item.group === group);
                  if (groupItems.length === 0) return null;
                  return (
                    <div key={group}>
                      <div className="command-group-label">{group}</div>
                      {groupItems.map((item) => {
                        const index = filtered.indexOf(item);
                        const active = index === activeIndex;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={cn('command-item', active && 'is-active')}
                            onMouseEnter={() => setActiveIndex(index)}
                            onClick={() => run(item)}
                          >
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-[var(--line)] bg-[var(--surface-muted)]">
                              <Icon size={13} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[0.74rem] font-bold">{item.label}</span>
                              <span className="mt-0.5 block truncate text-[9px] font-medium text-[var(--ink-muted)]">
                                {item.description}
                              </span>
                            </span>
                            {active ? (
                              <span className="kbd shrink-0">
                                <CornerDownLeft size={9} />
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] bg-[var(--surface-muted)] px-4 py-2.5">
              <div className="flex items-center gap-3 text-[8px] font-bold uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1">
                  <ArrowUp size={9} />
                  <ArrowDown size={9} />
                  navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <CornerDownLeft size={9} />
                  open
                </span>
              </div>
              <span className="text-[8px] font-bold uppercase tracking-[0.1em] text-[var(--ink-faint)]">
                KARYASETU command
              </span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
