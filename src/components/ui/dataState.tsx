import type { ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Card } from './primitives';
import { apiErrorMessage, isForbidden } from '../../lib/useApiResource';

export function LoadingBlock({ label = 'Loading workspace data…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-[0.72rem] font-semibold text-[var(--ink-muted)]" role="status">
      <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--line-strong)] border-t-[var(--accent)]" />
      {label}
    </div>
  );
}

export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <Card key={index} className="p-4">
          <div className="skeleton-line h-2 w-20" />
          <div className="skeleton-line mt-3 h-5 w-24" />
          <div className="skeleton-line mt-2 h-2 w-32" />
        </Card>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-4" aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton-line h-8 w-full" />
      ))}
    </div>
  );
}

export function ErrorBlock({
  error,
  onRetry,
  compact = false,
}: {
  error: unknown;
  onRetry?: () => void;
  compact?: boolean;
}) {
  const forbidden = isForbidden(error);
  return (
    <Card className={compact ? 'p-4' : 'p-8'}>
      <div className="flex flex-col items-center text-center">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--rose-soft)] text-[var(--rose)]">
          <AlertTriangle size={18} />
        </span>
        <p className="mt-3 text-[0.8rem] font-bold text-[var(--ink)]">
          {forbidden ? 'You do not have access to this view' : 'Could not load workspace data'}
        </p>
        <p className="mt-1 max-w-sm text-[0.72rem] leading-relaxed text-[var(--ink-muted)]">
          {forbidden
            ? 'This module is restricted by your role. Ask an administrator if you believe you need access.'
            : apiErrorMessage(error)}
        </p>
        {onRetry && !forbidden ? (
          <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
            <RefreshCw size={11} /> Retry
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

export function ResourceBoundary({
  loading,
  error,
  onRetry,
  skeleton,
  children,
}: {
  loading: boolean;
  error: unknown;
  onRetry?: () => void;
  skeleton?: ReactNode;
  children: ReactNode;
}) {
  if (loading) return <>{skeleton ?? <LoadingBlock />}</>;
  if (error) return <ErrorBlock error={error} onRetry={onRetry} />;
  return <>{children}</>;
}
