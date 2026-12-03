import { useEffect, useRef } from 'react';
import { ArrowRight, ShieldCheck, X } from 'lucide-react';
import { MODULE_TABS } from './content';
import type { LandingActions, LandingModal } from './types';

export function LandingModals({
  modal,
  onClose,
  actions,
}: {
  modal: LandingModal;
  onClose: () => void;
  actions: LandingActions;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = modal !== null;

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="landing-modal-title"
        className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-neutral-border bg-white shadow-architectural-lg"
      >
        <div className="flex items-center justify-between bg-navy-midnight px-6 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="h-2.5 w-2.5 rounded-full bg-electric-yellow" />
            <h3 id="landing-modal-title" className="font-display text-base font-bold">
              {modal === 'demo' ? 'KARYASETU Platform Walkthrough' : 'Contact KARYASETU'}
            </h3>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-light transition-colors hover:bg-navy-deep hover:text-white"
            aria-label="Close dialog"
          >
            <X size={18} />
          </button>
        </div>

        {modal === 'demo' ? (
          <div className="space-y-5 p-6 sm:p-8">
            <div className="space-y-3 rounded-xl border border-neutral-border bg-neutral-ivory p-5">
              <span className="text-[11px] font-bold uppercase tracking-widest text-navy-deep">
                Connected Architecture
              </span>
              <h4 className="font-display text-xl font-bold text-navy-midnight">
                Eight Modules. One Unified Workforce Model.
              </h4>
              <p className="text-sm leading-relaxed text-neutral-muted">
                Explore how Overview Dashboard, Employee Directory, Skills
                Intelligence, Growth Plans, Workload Pulse, deterministic Opportunity
                Matcher, Recognition Hub, and Audit History connect inside a single
                enterprise workspace.
              </p>
            </div>

            <ul className="grid grid-cols-1 gap-2 text-xs font-semibold text-navy-midnight sm:grid-cols-2">
              {MODULE_TABS.map((tab, index) => (
                <li
                  key={tab.key}
                  className="flex items-center gap-2 rounded-lg border border-neutral-light bg-white px-3 py-2"
                >
                  <span className="font-mono text-[10px] text-neutral-muted">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  {tab.label}
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-neutral-border px-5 py-2.5 text-sm font-semibold text-navy-deep transition-colors hover:bg-neutral-ivory"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  actions.onScrollTo('experience');
                }}
                className="rounded-lg bg-electric-yellow px-5 py-2.5 text-sm font-bold text-navy-midnight shadow-yellow-cta transition-colors hover:bg-electric-gold"
              >
                Launch Interactive Showcase
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  actions.onEnterApp();
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-navy-midnight px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-navy-deep"
              >
                {actions.authenticated ? 'Open workspace' : 'Sign in'}
                <ArrowRight size={14} className="text-electric-yellow" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5 p-6 sm:p-8">
            <div className="space-y-3 rounded-xl border border-neutral-border bg-neutral-ivory p-5">
              <span className="text-[11px] font-bold uppercase tracking-widest text-navy-deep">
                Workspace Access
              </span>
              <h4 className="font-display text-xl font-bold text-navy-midnight">
                Accounts are issued by your administrator.
              </h4>
              <p className="text-sm leading-relaxed text-neutral-muted">
                KARYASETU workspaces are provisioned per organisation. Ask your
                workforce administrator for an account, a role assignment, or a
                password reset. Signed-in employees can raise access requests with
                their administrator directly.
              </p>
            </div>

            <p className="flex items-start gap-2 text-xs leading-relaxed text-neutral-muted">
              <ShieldCheck size={15} className="mt-0.5 shrink-0 text-navy-deep" aria-hidden="true" />
              For security, account details are never shared publicly. Password resets
              are issued as single-use links by an administrator.
            </p>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-neutral-border px-5 py-2.5 text-sm font-semibold text-navy-deep transition-colors hover:bg-neutral-ivory"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  actions.onEnterApp();
                }}
                className="inline-flex items-center gap-2 rounded-lg bg-navy-midnight px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-navy-deep"
              >
                {actions.authenticated ? 'Open workspace' : 'Go to sign in'}
                <ArrowRight size={14} className="text-electric-yellow" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
