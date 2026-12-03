import type { SessionGate } from '../lib/routeGuard';
import type { LandingModuleKey } from './content';

export interface LandingActions {
  session: SessionGate;
  authenticated: boolean;
  /** /dashboard when signed in, otherwise /login. */
  onEnterApp: () => void;
  onJumpToShowcase: (key: LandingModuleKey) => void;
  onScrollTo: (id: string) => void;
  onOpenDemo: () => void;
  onOpenContact: () => void;
}

export type LandingModal = 'demo' | 'contact' | null;