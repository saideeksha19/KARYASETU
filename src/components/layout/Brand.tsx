import { cn } from '../../lib/cn';
/**
 * KARYASETU brand mark — Geometric K monogram.
 *
 * A minimal geometric letter K: vertical stem with two diagonal arms
 * and Electric Yellow accent dot. Designed to remain recognizable
 * at small sizes (favicon 16px).
 *
 * Midnight Navy (#101B35) as primary structure, Electric Yellow (#F2C94C)
 * as distinctive accent. Works on both light and dark backgrounds.
 */
export function BrandMark({
  size = 40,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={cn('shrink-0', className)}
    >
      <path
        d="M11 7 H17 V17.5 L27.5 7 H35 L22 20 L35 33 H27.5 L17 22.5 V33 H11 Z"
        fill="#101B35"
      />
      <rect x="30" y="6" width="5" height="5" rx="1" fill="#F2C94C" />
    </svg>
  );
}
export function Brand({
  collapsed = false,
  compact = false,
}: {
  collapsed?: boolean;
  compact?: boolean;
}) {
  const size = compact ? 36 : 40;
  return (
    <div className={cn('flex items-center gap-3', collapsed && 'justify-center')}>
      <span
        className={cn(
          'relative grid shrink-0 place-items-center overflow-hidden rounded-[0.95rem] border border-white/10 shadow-[0_8px_24px_-10px_rgba(16,27,53,0.9)]',
          compact ? 'h-9 w-9' : 'h-10 w-10'
        )}
        role="img"
        aria-label="KARYASETU logo"
      >
        <BrandMark size={size} />
      </span>
      {!collapsed ? (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[0.82rem] font-extrabold tracking-[0.19em] text-white">
              KARYASETU
            </span>
            <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[7px] font-extrabold uppercase tracking-[0.13em] text-[#F8E7A1]/80">
              Beta
            </span>
          </div>
          <p className="mt-0.5 truncate text-[8.5px] font-semibold uppercase tracking-[0.15em] text-[var(--sidebar-muted)]">
            Workforce intelligence
          </p>
        </div>
      ) : null}
    </div>
  );
}
