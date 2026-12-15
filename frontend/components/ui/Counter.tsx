"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";

/**
 * Animated number. It only counts up to a value it is given - it never computes one.
 * The final value is in the DOM from the first render (screen readers, no-JS, reduced motion).
 */
export function Counter({ value, digits = 3, className }: { value: number; digits?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const text = value.toFixed(digits);

  useEffect(() => {
    const node = ref.current;
    if (!node || reduce) return;
    const controls = animate(0, value, {
      duration: 0.9, ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => { node.textContent = latest.toFixed(digits); },
      onComplete: () => { node.textContent = text; },
    });
    return () => { controls.stop(); node.textContent = text; };
  }, [value, digits, reduce, text]);

  return (
    <span className={className} aria-label={text}>
      <span ref={ref} aria-hidden="true">{text}</span>
    </span>
  );
}
