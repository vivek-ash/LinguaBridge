import { useEffect } from 'react';
import { animate, motion, useMotionValue, useTransform } from 'framer-motion';
import { useMotionAllowed } from '@/hooks/useMotionAllowed';

/** Counts to a figure once it has loaded. Screen readers get the final value only. */
export function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const allowed = useMotionAllowed();
  const mv = useMotionValue(allowed ? 0 : value);
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString() + suffix);

  useEffect(() => {
    if (!allowed) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1] });
    return () => controls.stop();
  }, [allowed, mv, value]);

  return (
    <>
      <span className="sr-only">{value.toLocaleString() + suffix}</span>
      <motion.span aria-hidden className="tabular-nums">{text}</motion.span>
    </>
  );
}
