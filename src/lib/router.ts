import { useCallback, useEffect, useState } from 'react';
import { getModuleByPath } from './navigation';

function normalizePath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.replace(/\/+$/, '') || '/';
}

function currentPath(): string {
  return normalizePath(window.location.pathname);
}

const STATIC_TITLES: Record<string, string> = {
  '/': 'KARYASETU — Workforce Intelligence & Talent Growth Platform',
  '/login': 'Sign in · KARYASETU',
  '/dashboard': 'Overview · KARYASETU',
};

export interface NavigateOptions {
  /** Replace the current history entry instead of pushing a new one. */
  replace?: boolean;
}

export function useRouter(): {
  path: string;
  navigate: (path: string, options?: NavigateOptions) => void;
} {
  const [path, setPath] = useState<string>(() => currentPath());

  useEffect(() => {
    const onPopState = () => setPath(currentPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title =
      STATIC_TITLES[path] ?? `${getModuleByPath(path).label} · KARYASETU`;
  }, [path]);

  const navigate = useCallback(
    (nextPath: string, options: NavigateOptions = {}) => {
      const normalized = normalizePath(nextPath);
      if (normalized === currentPath()) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (options.replace) {
        window.history.replaceState({}, '', normalized);
      } else {
        window.history.pushState({}, '', normalized);
      }
      setPath(normalized);
      const reduceMotion = window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    },
    []
  );

  return { path, navigate };
}
