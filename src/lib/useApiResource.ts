import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

export interface ApiResource<T> {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: ApiError | Error | null;
  reload: () => void;
}

/**
 * Loads an API resource and keeps the last successful value while a reload is
 * in flight. Late responses from superseded requests are ignored.
 */
export function useApiResource<T>(
  loader: () => Promise<T>,
  deps: unknown[],
  options: { enabled?: boolean } = {}
): ApiResource<T> {
  const enabled = options.enabled ?? true;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const hasDataRef = useRef(false);
  hasDataRef.current = data !== null;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    if (hasDataRef.current) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    loaderRef
      .current()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(caught instanceof Error ? caught : new Error('The request failed.'));
      })
      .finally(() => {
        if (cancelled) return;
        setLoading(false);
        setRefreshing(false);
      });

    return () => {
      cancelled = true;
    };
    // The caller controls re-fetching through deps + reload().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, reloadToken, ...deps]);

  const reload = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  return { data, loading, refreshing, error, reload };
}

export interface ApiMutation<TArgs extends unknown[], TResult> {
  run: (...args: TArgs) => Promise<TResult>;
  pending: boolean;
}

export function useApiMutation<TArgs extends unknown[], TResult>(
  mutator: (...args: TArgs) => Promise<TResult>
): ApiMutation<TArgs, TResult> {
  const [pending, setPending] = useState(false);
  const mutatorRef = useRef(mutator);
  mutatorRef.current = mutator;

  const run = useCallback(async (...args: TArgs) => {
    setPending(true);
    try {
      return await mutatorRef.current(...args);
    } finally {
      setPending(false);
    }
  }, []);

  return { run, pending };
}

/** Human-readable message, including the first validation detail when present. */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const details = error.details;
    if (details && !Array.isArray(details) && 'retryAfterSeconds' in details) {
      return `${error.message} Try again in ${details.retryAfterSeconds ?? 60} seconds.`;
    }
    if (details && !Array.isArray(details)) {
      const first = Object.values(details)[0];
      if (Array.isArray(first) && first.length > 0) {
        return `${error.message} ${first[0]}`;
      }
    }
    return error.message;
  }
  if (error instanceof TypeError) {
    return 'The workspace service is unreachable. Check your connection and try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'The request could not be completed.';
}

/** Field-level validation messages keyed by the request field name. */
export function apiFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || !error.details) return {};
  if (Array.isArray(error.details)) {
    return Object.fromEntries(
      error.details
        .filter((item) => item.path && item.message)
        .map((item) => [String(item.path), String(item.message)])
    );
  }
  if ('retryAfterSeconds' in error.details) return {};
  return Object.fromEntries(
    Object.entries(error.details).map(([field, messages]) => [
      field,
      Array.isArray(messages) ? messages[0] : String(messages),
    ])
  );
}

export function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}

export function localDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Monday of the current ISO week, matching the workload check-in convention. */
export function currentWeekStartDate(): string {
  const date = new Date();
  const day = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - day);
  return localDateString(date);
}

export function downloadCsv(filename: string, rows: Array<Array<string | number>>): void {
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
