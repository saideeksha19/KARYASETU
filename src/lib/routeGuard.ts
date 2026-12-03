import { MODULES } from './navigation';

/**
 * Session state as the router sees it. `checking` covers the first `/api/auth/me`
 * request so a signed-in reload never flashes the public landing page.
 */
export type SessionGate = 'checking' | 'authenticated' | 'anonymous';

export type RouteView = 'landing' | 'login' | 'loading' | 'dashboard' | 'redirect';

export interface RouteResolution {
  view: RouteView;
  /** Present when `view === 'redirect'`. */
  redirectTo?: string;
}

export const LANDING_PATH = '/';
export const LOGIN_PATH = '/login';
export const DASHBOARD_PATH = '/dashboard';

const DASHBOARD_PATHS = new Set(MODULES.map((module) => module.path));

export function isDashboardPath(path: string): boolean {
  return DASHBOARD_PATHS.has(path);
}

/**
 * Single source of truth for the public/private split:
 * - `/` is always the public landing page, signed in or not.
 * - `/login` sends authenticated users to the dashboard.
 * - Dashboard modules require a verified session; unauthenticated visitors are
 *   redirected to `/login`, and the session is confirmed before rendering.
 *
 * When the session is still 'checking', /login shows the login form (not a
 * redirect) so that the page can render immediately without a flash. The
 * redirect only happens once the session is confirmed as 'authenticated'.
 */
export function resolveRoute(path: string, session: SessionGate): RouteResolution {
  if (path === LOGIN_PATH) {
    // Only redirect to dashboard if we are SURE the user is authenticated.
    // While checking, show the login page so unauthenticated users see the
    // sign-in form immediately instead of a redirect flash.
    if (session === 'authenticated') {
      return { view: 'redirect', redirectTo: DASHBOARD_PATH };
    }
    if (session === 'checking') {
      // Show loading briefly while checking, but do not redirect.
      // This prevents the login page from being hidden during the check.
      return { view: 'login' };
    }
    return { view: 'login' };
  }

  if (path === LANDING_PATH) {
    return { view: 'landing' };
  }

  if (isDashboardPath(path)) {
    if (session === 'checking') return { view: 'loading' };
    if (session === 'anonymous') return { view: 'redirect', redirectTo: LOGIN_PATH };
    return { view: 'dashboard' };
  }

  return {
    view: 'redirect',
    redirectTo: session === 'authenticated' ? DASHBOARD_PATH : LANDING_PATH,
  };
}