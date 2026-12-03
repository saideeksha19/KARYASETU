import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type RefObject,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FlaskConical,
  Info,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/cn';
import { initials } from '../../lib/format';
import { useApp } from '../../providers/AppProvider';
import type { Tone } from '../../types';

/* -------------------------------------------------------------------------- */
/* Buttons                                                                    */
/* -------------------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'soft' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { variant = 'secondary', size = 'md', block, className, children, ...props },
    ref
  ) {
    return (
      <button
        ref={ref}
        className={cn(
          'btn',
          `btn--${variant}`,
          size !== 'md' && `btn--${size}`,
          block && 'btn--block',
          className
        )}
        {...props}
      >
        {children}
      </button>
    );
  }
);

/* -------------------------------------------------------------------------- */
/* Cards                                                                      */
/* -------------------------------------------------------------------------- */

export function Card({
  className,
  hover,
  solid,
  ...props
}: HTMLAttributes<HTMLDivElement> & { hover?: boolean; solid?: boolean }) {
  return (
    <div
      className={cn('card', hover && 'card-hover', solid && 'card-solid', className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  subtitle,
  action,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('card-header', className)}>
      <div className="min-w-0">
        <div className="card-title">{title}</div>
        {subtitle ? <div className="card-subtitle">{subtitle}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function CardBody({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('card-body', className)} {...props} />;
}

/* -------------------------------------------------------------------------- */
/* Badges & avatars                                                           */
/* -------------------------------------------------------------------------- */

export function Badge({
  tone = 'neutral',
  dot,
  className,
  children,
}: {
  tone?: Tone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span className={cn('badge', `badge--${tone}`, className)}>
      {dot ? <span className="badge-dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

const avatarTones: Record<Tone, string> = {
  indigo: 'linear-gradient(140deg, #324e7b, #101b35)',
  violet: 'linear-gradient(140deg, #f2c94c, #a67c00)',
  teal: 'linear-gradient(140deg, #2dd4bf, #0f766e)',
  amber: 'linear-gradient(140deg, #fbbf24, #b45309)',
  rose: 'linear-gradient(140deg, #fb7185, #be123c)',
  success: 'linear-gradient(140deg, #4ade80, #15803d)',
  neutral: 'linear-gradient(140deg, #94a3b8, #475569)',
};

const avatarSizes = {
  xs: 'h-6 w-6 text-[9px]',
  sm: 'h-8 w-8 text-[10px]',
  md: 'h-10 w-10 text-[11px]',
  lg: 'h-14 w-14 text-sm',
} as const;

export function Avatar({
  name,
  tone = 'indigo',
  size = 'md',
  className,
  status,
}: {
  name: string;
  tone?: Tone;
  size?: keyof typeof avatarSizes;
  className?: string;
  status?: 'active' | 'on_leave';
}) {
  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      <span
        className={cn(
          'inline-flex items-center justify-center rounded-full font-extrabold tracking-wide text-white shadow-sm ring-2 ring-[var(--surface-solid)]',
          avatarSizes[size]
        )}
        style={{ backgroundImage: avatarTones[tone] }}
        aria-hidden="true"
      >
        {initials(name)}
      </span>
      {status ? (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--surface-solid)]',
            status === 'active' ? 'bg-emerald-500' : 'bg-amber-400'
          )}
          title={status === 'active' ? 'Active' : 'On leave'}
        />
      ) : null}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Progress                                                                   */
/* -------------------------------------------------------------------------- */

export function Progress({
  value,
  tone = 'indigo',
  height = 6,
  label,
  className,
}: {
  value: number;
  tone?: 'indigo' | 'teal' | 'amber' | 'rose';
  height?: number;
  label?: string;
  className?: string;
}) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div
      className={cn('progress-track', className)}
      style={{ height }}
      role="progressbar"
      aria-label={label ?? 'Progress'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
    >
      <div
        className={cn('progress-fill', tone !== 'indigo' && `progress-fill--${tone}`)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Inputs                                                                     */
/* -------------------------------------------------------------------------- */

export function SearchInput({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="search-wrap">
      <Search size={14} aria-hidden="true" />
      <input className={cn('input', className)} type="search" {...props} />
    </div>
  );
}

export function Select({
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn('select', className)} {...props}>
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] text-[var(--ink-muted)]">{hint}</span> : null}
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* Segmented control & tabs                                                   */
/* -------------------------------------------------------------------------- */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  const id = useId();
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={cn('segmented-item', active && 'is-active')}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {active ? (
              <motion.span
                layoutId={`segmented-${id}`}
                className="segmented-active-bg"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              />
            ) : null}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: Array<TabOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      className={cn('flex flex-wrap items-center gap-1', className)}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            className={cn(
              'relative rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition-colors',
              active
                ? 'text-[var(--ink)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            )}
            onClick={() => onChange(option.value)}
          >
            {active ? (
              <motion.span
                layoutId={`tab-${id}`}
                className="absolute inset-0 rounded-lg border border-[var(--line)] bg-[var(--surface-raised)] shadow-sm"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            ) : null}
            <span className="relative inline-flex items-center gap-1.5">
              {option.label}
              {typeof option.count === 'number' ? (
                <span className="rounded-full bg-[var(--surface-inset)] px-1.5 py-0.5 text-[9px] font-extrabold text-[var(--ink-muted)]">
                  {option.count}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Page header & sample data labels                                           */
/* -------------------------------------------------------------------------- */

export function SampleDataBadge() {
  return (
    <Badge tone="violet">
      <FlaskConical size={10} aria-hidden="true" />
      Sample data
    </Badge>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  sample = false,
}: {
  eyebrow: string;
  title: ReactNode;
  description: string;
  actions?: ReactNode;
  sample?: boolean;
}) {
  return (
    <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div className="min-w-0 max-w-3xl">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="eyebrow">{eyebrow}</span>
          {sample ? <SampleDataBadge /> : null}
        </div>
        <h1 className="text-[1.65rem] font-extrabold leading-[1.1] tracking-[-0.045em] text-[var(--ink)] sm:text-[2rem]">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-[0.82rem] leading-relaxed text-[var(--ink-muted)]">
          {description}
        </p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Modal & drawer                                                             */
/* -------------------------------------------------------------------------- */

function useDialogFocus(
  open: boolean,
  onClose: () => void,
  ref: RefObject<HTMLDivElement | null>
) {
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusable = node?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
    );
    focusable?.[0]?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus();
    };
  }, [open, onClose, ref]);
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = '34rem',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  maxWidth?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  useDialogFocus(open, onClose, ref);
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={ref}
            className="modal"
            style={{ maxWidth }}
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduceMotion ? false : { opacity: 0, y: 12, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.99 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
              <div>
                <h2 className="text-[0.95rem] font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                  {title}
                </h2>
                {description ? (
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-[var(--ink-muted)]">
                    {description}
                  </p>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="Close dialog"
                className="-mr-1 -mt-1"
              >
                <X size={15} />
              </Button>
            </div>
            <div className="px-5 py-4">{children}</div>
            {footer ? (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] bg-[var(--surface-muted)] px-5 py-3.5">
                {footer}
              </div>
            ) : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  useDialogFocus(open, onClose, ref);
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            className="drawer-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
            onClick={onClose}
          />
          <motion.aside
            ref={ref}
            className="drawer"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={reduceMotion ? false : { x: '100%' }}
            animate={{ x: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { x: '100%' }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] px-5 py-4">
              <div>
                <h2 className="text-[0.95rem] font-extrabold tracking-[-0.02em] text-[var(--ink)]">
                  {title}
                </h2>
                {subtitle ? (
                  <p className="mt-1 text-[0.72rem] text-[var(--ink-muted)]">{subtitle}</p>
                ) : null}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="Close panel"
                className="-mr-1 -mt-1"
              >
                <X size={15} />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
            {footer ? (
              <div className="border-t border-[var(--line)] bg-[var(--surface-muted)] px-5 py-3.5">
                {footer}
              </div>
            ) : null}
          </motion.aside>
        </>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}

/* -------------------------------------------------------------------------- */
/* Toasts                                                                     */
/* -------------------------------------------------------------------------- */

const toastIcons: Record<string, LucideIcon> = {
  indigo: Info,
  violet: Info,
  teal: CheckCircle2,
  amber: AlertTriangle,
  rose: AlertTriangle,
  success: CheckCircle2,
  neutral: Info,
};

export function ToastViewport() {
  const { toasts, dismissToast } = useApp();
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="toast-viewport" role="region" aria-label="Notifications">
      <AnimatePresence>
        {toasts.map((toast) => {
          const Icon = toastIcons[toast.tone] ?? Info;
          return (
            <motion.div
              key={toast.id}
              className="toast"
              role="status"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              <span className={cn('badge mt-0.5 h-6 w-6 justify-center rounded-full p-0', `badge--${toast.tone}`)}>
                <Icon size={12} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[0.75rem] font-bold text-[var(--ink)]">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-[0.66rem] leading-relaxed text-[var(--ink-muted)]">
                    {toast.description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink)]"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
              >
                <X size={12} />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
}

/* -------------------------------------------------------------------------- */
/* Misc                                                                       */
/* -------------------------------------------------------------------------- */

export function ChevronSelectIcon() {
  return <ChevronDown size={13} aria-hidden="true" />;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--ink-muted)]">
        <Icon size={19} aria-hidden="true" />
      </span>
      <p className="text-[0.82rem] font-bold text-[var(--ink)]">{title}</p>
      <p className="mt-1 max-w-xs text-[0.72rem] leading-relaxed text-[var(--ink-muted)]">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
