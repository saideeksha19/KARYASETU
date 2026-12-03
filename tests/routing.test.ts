import { describe, expect, it } from 'vitest';
import {
  canAccess,
  firstAllowedPath,
  MODULES,
  allowedModules,
} from '../src/lib/navigation';
import {
  DASHBOARD_PATH,
  LOGIN_PATH,
  isDashboardPath,
  resolveRoute,
} from '../src/lib/routeGuard';
import type { Role } from '../src/types';

const DASHBOARD_PATHS = [
  '/dashboard',
  '/directory',
  '/skills',
  '/growth',
  '/workload',
  '/opportunities',
  '/recognition',
  '/audit',
];

describe('public and private route resolution', () => {
  it('serves the landing page at / whether or not a session exists', () => {
    expect(resolveRoute('/', 'authenticated')).toEqual({ view: 'landing' });
    expect(resolveRoute('/', 'anonymous')).toEqual({ view: 'landing' });
    expect(resolveRoute('/', 'checking')).toEqual({ view: 'landing' });
  });

  it('shows /login to signed-out visitors', () => {
    expect(resolveRoute('/login', 'anonymous')).toEqual({ view: 'login' });
  });

  it('moves authenticated visitors away from /login', () => {
    expect(resolveRoute('/login', 'authenticated')).toEqual({
      view: 'redirect',
      redirectTo: DASHBOARD_PATH,
    });
  });

  it('waits for the session check before rendering a dashboard module', () => {
    for (const path of DASHBOARD_PATHS) {
      expect(resolveRoute(path, 'checking')).toEqual({ view: 'loading' });
    }
  });

  it('redirects unauthenticated visitors on every protected module route', () => {
    for (const path of DASHBOARD_PATHS) {
      expect(resolveRoute(path, 'anonymous')).toEqual({
        view: 'redirect',
        redirectTo: LOGIN_PATH,
      });
    }
  });

  it('renders dashboard modules for authenticated sessions', () => {
    for (const path of DASHBOARD_PATHS) {
      expect(resolveRoute(path, 'authenticated')).toEqual({ view: 'dashboard' });
    }
  });

  it('treats only the eight module routes as dashboard paths', () => {
    expect(DASHBOARD_PATHS.every(isDashboardPath)).toBe(true);
    expect(isDashboardPath('/')).toBe(false);
    expect(isDashboardPath('/login')).toBe(false);
    expect(isDashboardPath('/unknown')).toBe(false);
  });

  it('sends unknown paths home, or to the dashboard when signed in', () => {
    expect(resolveRoute('/does-not-exist', 'anonymous')).toEqual({
      view: 'redirect',
      redirectTo: '/',
    });
    expect(resolveRoute('/does-not-exist', 'authenticated')).toEqual({
      view: 'redirect',
      redirectTo: DASHBOARD_PATH,
    });
  });
});

describe('eight-module navigation and role access', () => {
  it('registers all eight modules exactly once', () => {
    expect(MODULES).toHaveLength(8);
    expect(MODULES.map((module) => module.key)).toEqual([
      'overview',
      'directory',
      'skills',
      'growth',
      'workload',
      'opportunities',
      'recognition',
      'audit',
    ]);
    expect(MODULES.map((module) => module.path)).toEqual(DASHBOARD_PATHS);
  });

  it('lets administrators reach every module', () => {
    expect(allowedModules('admin')).toHaveLength(8);
    expect(resolveRoute('/audit', 'authenticated').view).toBe('dashboard');
  });

  it('gives managers the workforce modules but not audit history', () => {
    expect(allowedModules('manager')).toHaveLength(7);
    const audit = MODULES.find((module) => module.key === 'audit')!;
    expect(canAccess(audit, 'manager')).toBe(false);
  });

  it('keeps employees to personal growth, workload and opportunity views', () => {
    const employeeKeys = allowedModules('employee').map((module) => module.key);
    expect(employeeKeys).toEqual([
      'overview',
      'skills',
      'growth',
      'workload',
      'opportunities',
      'recognition',
    ]);
    const directory = MODULES.find((module) => module.key === 'directory')!;
    expect(canAccess(directory, 'employee')).toBe(false);
  });

  it('sends each role to a module it can access', () => {
    const roles: Role[] = ['admin', 'manager', 'employee'];
    for (const role of roles) {
      const destination = firstAllowedPath(role);
      expect(DASHBOARD_PATHS).toContain(destination);
      const module = MODULES.find((item) => item.path === destination)!;
      expect(canAccess(module, role)).toBe(true);
    }
    expect(firstAllowedPath('employee')).toBe('/dashboard');
  });
});
