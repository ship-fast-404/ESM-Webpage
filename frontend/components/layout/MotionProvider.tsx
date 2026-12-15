"use client";

import { MotionConfig } from "framer-motion";

/** reducedMotion="user": Framer Motion drops transform/layout animation when the OS asks for reduced motion. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
