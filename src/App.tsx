import { Suspense, lazy, useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { AppProvider, useApp } from './providers/AppProvider';
import { useRouter } from './lib/router';
import { DASHBOARD_PATH, resolveRoute, type SessionGate } from './lib/routeGuard';

const LandingPage = lazy(() =>
  import('./landing/LandingPage').then((module) => ({ default: module.LandingPage }))
);
const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((module) => ({ default: module.LoginPage }))
);
const AuditPage = lazy(() =>
  import('./pages/AuditPage').then((module) => ({ default: module.AuditPage }))
);
const DirectoryPage = lazy(() =>
  import('./pages/DirectoryPage').then((module) => ({ default: module.DirectoryPage }))
);
const GrowthPage = lazy(() =>
  import('./pages/GrowthPage').then((module) => ({ default: module.GrowthPage }))
);
const OpportunitiesPage = lazy(() =>
  import('./pages/OpportunitiesPage').then((module) => ({ default: module.OpportunitiesPage }))
);
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((module) => ({ default: module.OverviewPage }))
);
const RecognitionPage = lazy(() =>
  import('./pages/RecognitionPage').then((module) => ({ default: module.RecognitionPage }))
);
const SkillsPage = lazy(() =>
  import('./pages/SkillsPage').then((module) => ({ default: module.SkillsPage }))
);
const WorkloadPage = lazy(() =>
  import('./pages/WorkloadPage').then((module) => ({ default: module.WorkloadPage }))

);

function RouteLoader({ label }: { label: string }) {
  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#101B35] text-[#E8EDF5]"
      role="status"
      aria-live="polite"
    >
      <span className="relative grid h-14 w-14 place-items-center rounded-2xl border border-[#324E7B] bg-[#16244a]">
        <svg viewBox="0 0 36 36" className="h-8 w-8" aria-hidden="true">
          <rect x="7" y="10" width="2.8" height="16" rx="1.4" fill="#E8EDF5" />
          <rect x="26.2" y="10" width="2.8" height="16" rx="1.4" fill="#E8EDF5" />
          <path
            d="M8.4 12.4 C 8.4 9, 15 7.2, 18 7.2 C 21 7.2, 27.6 9, 27.6 12.4"
            fill="none"
            stroke="#F2C94C"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="18" cy="7.2" r="2.4" fill="#F2C94C" />
          <circle cx="18" cy="7.2" r="1.1" fill="#F8E7A1" />
          <circle cx="8.4" cy="27" r="1.3" fill="#F2C94C" opacity="0.7" />
          <circle cx="27.6" cy="27" r="1.3" fill="#F2C94C" opacity="0.7" />
        </svg>
        <span className="absolute inset-0 animate-ping rounded-2xl border border-[#F2C94C]/30" />
      </span>
      <div className="text-center">
        <p className="text-[0.7rem] font-extrabold uppercase tracking-[0.22em] text-[#F2C94C]">
          KARYASETU
        </p>
        <p className="mt-1 text-xs text-[#9fb0cc]">{label}</p>
      </div>
    </div>
  );
}

function Workspace({ path, navigate }: { path: string; navigate: ReturnType<typeof useRouter>['navigate'] }) {
  const page = (() => {
    switch (path) {
      case '/directory':
        return <DirectoryPage navigate={navigate} />;
      case '/skills':
        return <SkillsPage navigate={navigate} />;
      case '/growth':
        return <GrowthPage />;
      case '/workload':
        return <WorkloadPage />;
      case '/opportunities':
        return <OpportunitiesPage />;
      case '/recognition':
        return <RecognitionPage />;
      case '/audit':
        return <AuditPage navigate={navigate} />;
      case DASHBOARD_PATH:
      default:
        return <OverviewPage navigate={navigate} />;
    }
  })();

  return (
    <AppShell path={path} navigate={navigate}>
      {page}
    </AppShell>
  );
}

function Routes() {
  const { path, navigate } = useRouter();
  const { backendStatus, sessionUser, refreshSession } = useApp();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const session: SessionGate =
    backendStatus === 'checking'
      ? 'checking'
      : sessionUser
        ? 'authenticated'
        : 'anonymous';
  const resolution = resolveRoute(path, session);

  useEffect(() => {
    if (resolution.view === 'redirect' && resolution.redirectTo) {
      navigate(resolution.redirectTo, { replace: true });
    }
  }, [resolution.view, resolution.redirectTo, navigate]);

  if (resolution.view === 'loading') {
    return <RouteLoader label="Verifying your workspace session…" />;
  }

  if (resolution.view === 'redirect') {
    return (
      <RouteLoader
        label={
          session === 'authenticated'
            ? 'Opening your workspace…'
            : 'Redirecting to the sign-in page…'
        }
      />
    );
  }

  if (resolution.view === 'landing') {
    return (
      <Suspense fallback={<RouteLoader label="Loading KARYASETU…" />}>
        <LandingPage
          authenticated={session === 'authenticated'}
          session={session}
          onEnterApp={() =>
            navigate(session === 'authenticated' ? DASHBOARD_PATH : '/login')
          }
        />
      </Suspense>
    );
  }

  if (resolution.view === 'login') {
    return (
      <Suspense fallback={<RouteLoader label="Preparing secure sign-in…" />}>
        <LoginPage
          onAuthenticated={async () => {
            if (isRefreshing) return;
            setIsRefreshing(true);
            await refreshSession();
            navigate(DASHBOARD_PATH, { replace: true });
            setIsRefreshing(false);
          }}
          onBack={() => navigate('/')}
        />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<RouteLoader label="Loading workspace…" />}>
      <Workspace path={path} navigate={navigate} />
    </Suspense>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Routes />
    </AppProvider>
  );
}