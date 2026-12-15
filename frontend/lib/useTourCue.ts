"use client";

import { useEffect, useRef, useState } from "react";
import { TOUR_EVENT, type TourCue } from "./tour";

/** Lets an animation on the Methodology page follow the narrated tour: `handler` gets the value of each cue addressed to `name`. */
export function useTourCue(name: TourCue["name"], handler: (value: number) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const onCue = (event: Event) => { const detail = (event as CustomEvent<TourCue>).detail; if (detail?.name === name) latest.current(detail.value); };
    window.addEventListener(TOUR_EVENT, onCue);
    return () => window.removeEventListener(TOUR_EVENT, onCue);
  }, [name]);
}

/**
 * A small diagram that steps through `count` states: it advances by itself every `ms` once it is on screen, and
 * the narrated tour can put it on a given step, where it then holds for a while before carrying on.
 * `animated` is false on the server and under reduced motion, where a diagram should show everything at once.
 */
export function useTourSteps(name: TourCue["name"], count: number, ms: number) {
  const [step, setStep] = useState(0);
  const [animated, setAnimated] = useState(false);
  const [held, setHeld] = useState(false);
  const release = useRef(0);
  useEffect(() => { setAnimated(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); return () => window.clearTimeout(release.current); }, []);
  useEffect(() => {
    if (!animated || held) return;
    const timer = window.setInterval(() => setStep((value) => (value + 1) % count), ms);
    return () => window.clearInterval(timer);
  }, [animated, held, count, ms]);
  useTourCue(name, (value) => {
    setStep(Math.min(Math.max(value, 0), count - 1));
    setHeld(true); window.clearTimeout(release.current); release.current = window.setTimeout(() => setHeld(false), 16000);
  });
  return { step, animated };
}
