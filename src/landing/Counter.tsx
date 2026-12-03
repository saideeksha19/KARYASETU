import { useEffect, useRef, useState } from 'react';

/**
 * Animated integer counter that runs once when scrolled into view and is
 * skipped entirely for users who prefer reduced motion.
 */
export function Counter({
  target,
  className,
  duration = 900,
}: {
  target: number;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(target);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || target <= 0) {
      setValue(target);
      return;
    }

    let frame = 0;
    let started = false;
    let startedAt = 0;
    setValue(0);

    const tick = (now: number) => {
      if (!startedAt) startedAt = now;
      const t = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.max(1, Math.round(eased * target)));
      if (t < 1) {
        frame = window.requestAnimationFrame(tick);
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting || started) continue;
          started = true;
          frame = window.requestAnimationFrame(tick);
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.5 }
    );

    observer.observe(element);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [target, duration]);

  return (
    <span ref={ref} className={className}>
      {value}
    </span>
  );
}
