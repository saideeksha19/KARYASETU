import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PREVIEW_USER } from '../data/preview';
import { api, ApiError } from '../lib/api';
import type {
  BackendStatus,
  Role,
  SessionUser,
  ThemeMode,
  Tone,
} from '../types';
export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: Tone;
}
interface AppContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  role: Role;
  setRole: (role: Role) => void;
  roleLocked: boolean;
  user: SessionUser;
  sessionUser: SessionUser | null;
  backendStatus: BackendStatus;
  backendError: string | null;
  demoMode: boolean;
  refreshSession: () => Promise<void>;
  revalidateSession: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}
const AppContext = createContext<AppContextValue | null>(null);
function initialTheme(): ThemeMode {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark') {
    return 'dark';
  }
  return 'light';
}
export function AppProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  const [role, setRoleState] = useState<Role>('admin');
  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
  const [backendError, setBackendError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastTimers = useRef<number[]>([]);
  const lastSessionCheck = useRef<number>(Date.now());
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      window.localStorage.setItem('karyasetu-theme', theme);
    } catch {
      // Storage can be unavailable in privacy-restricted contexts.
    }
    const meta = document.querySelector('meta[name=\"theme-color\"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#070b14' : '#f3f4f9');
    }
  }, [theme]);
  const [demoMode, setDemoMode] = useState<boolean>(false);
  // Fetch demo mode from auth status once on mount.
  useEffect(() => {
    const fetchDemoMode = async () => {
      try {
        const response = await api.authStatus();
        setDemoMode(response.demoMode ?? false);
      } catch {
        // If the endpoint isn't available or fails, assume not demo mode.
      }
    };
    fetchDemoMode();
  }, []);
  /**
   * Revalidates an existing session without flashing the route loader. A 401
   * expires the client session (and route guards redirect to /login); transient
   * network failures keep the current view rather than signing the user out.
   */
  const revalidateSession = useCallback(async () => {
    lastSessionCheck.current = Date.now();
    try {
      const response = await api.session();
      if (response.authenticated && response.user) {
        setSessionUser(response.user);
        setRoleState(response.user.role);
        setBackendStatus('connected');
        setBackendError(null);
      } else {
        setSessionUser(null);
        setBackendStatus('offline');
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSessionUser(null);
        setBackendStatus('offline');
        setBackendError(null);
      }
    }
  }, []);
  const refreshSession = useCallback(async () => {
    return revalidateSession();
  }, []);
  useEffect(() => {
    const checkIfStale = () => {
      if (Date.now() - lastSessionCheck.current > 60_000) {
        void revalidateSession();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') checkIfStale();
    };
    window.addEventListener('focus', checkIfStale);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const interval = window.setInterval(() => {
      if (sessionUser) void revalidateSession();
    }, 5 * 60 * 1000);
    return () => {
      window.removeEventListener('focus', checkIfStale);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.clearInterval(interval);
    };
  }, [revalidateSession, sessionUser]);
  useEffect(() => {
    return () => {
      for (const timer of toastTimers.current) {
        window.clearTimeout(timer);
      }
    };
  }, []);
  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);
  const pushToast = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((current) => [...current.slice(-2), { ...toast, id }]);
      const timer = window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== id));
      }, 4800);
      toastTimers.current.push(timer);
    },
    []
  );
  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'light' ? 'dark' : 'light'));
  }, []);
  const setRole = useCallback(
    (nextRole: Role) => {
      if (backendStatus === 'connected') return;
      setRoleState(nextRole);
    },
    [backendStatus]
  );
  const value = useMemo<AppContextValue>(() => ({
    theme,
    toggleTheme,
    role,
    setRole,
    roleLocked: backendStatus === 'connected',
    user: sessionUser ?? { ...PREVIEW_USER, role },
    sessionUser,
    backendStatus,
    backendError,
    demoMode,
    refreshSession,
    revalidateSession,
    toasts,
    pushToast,
    dismissToast,
  }), [
    theme,
    toggleTheme,
    role,
    setRole,
    sessionUser,
    backendStatus,
    backendError,
    demoMode,
    refreshSession,
    revalidateSession,
    toasts,
    pushToast,
    dismissToast,
  ]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used inside AppProvider.');
  }
  return context;
}