"use client";

import { ChevronLeft, ChevronRight, Headphones, MoveVertical, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { TOUR, TOUR_EVENT, tourClip } from "@/lib/tour";

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/**
 * Narrated tour of the Methodology page. One recorded clip per stop; at each stop the page scrolls there and the
 * page's animations are moved to match the words. The reader stays in charge: scrolling by hand switches
 * auto-scroll off (the voice carries on), and the voice can be muted (the words then appear as a caption).
 */
export function MethodologyTour() {
  const audio = useRef<HTMLAudioElement | null>(null);
  const fired = useRef(new Set<number>());
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [follow, setFollow] = useState(true);
  const [progress, setProgress] = useState(0);
  const stop = TOUR[index];

  const scrollToStop = useCallback((i: number) => {
    const target = document.querySelector(TOUR[i].target);
    if (i === 0) window.scrollTo({ top: 0 }); else target?.scrollIntoView({ block: TOUR[i].block });
  }, []);
  const cue = (i: number, fraction: number) => {
    TOUR[i].cues.forEach((c, k) => { if (c.at <= fraction && !fired.current.has(k)) { fired.current.add(k); window.dispatchEvent(new CustomEvent(TOUR_EVENT, { detail: c })); } });
  };

  // One stop: scroll there (if following), start its clip, and fire its cues as the clip reaches them.
  useEffect(() => {
    if (!active) return;
    const player = audio.current ?? (audio.current = new Audio());
    fired.current = new Set();
    setProgress(0);
    if (follow) scrollToStop(index);
    cue(index, 0);
    const onTime = () => { if (player.duration > 0) { const f = player.currentTime / player.duration; setProgress(f); cue(index, f); } };
    const onEnd = () => { if (index < TOUR.length - 1) setIndex(index + 1); else setActive(false); };
    const onError = () => setActive(false);
    player.addEventListener("timeupdate", onTime); player.addEventListener("ended", onEnd); player.addEventListener("error", onError);
    player.src = tourClip(TOUR[index].id);
    player.muted = muted;
    if (!paused) player.play().catch(() => setActive(false));
    return () => { player.removeEventListener("timeupdate", onTime); player.removeEventListener("ended", onEnd); player.removeEventListener("error", onError); player.pause(); };
    // follow, muted and paused are applied by the effects below; they must not restart the clip.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, index, scrollToStop]);
  useEffect(() => { const player = audio.current; if (!player || !active) return; if (paused) player.pause(); else player.play().catch(() => setActive(false)); }, [paused, active]);
  useEffect(() => { if (audio.current) audio.current.muted = muted; }, [muted]);
  useEffect(() => () => { audio.current?.pause(); }, []);

  // Scrolling by hand hands control back to the reader: the voice carries on, the page stops moving by itself.
  useEffect(() => {
    if (!active || !follow) return;
    const release = () => setFollow(false);
    const onKey = (event: KeyboardEvent) => { if (SCROLL_KEYS.has(event.key) && !(event.target instanceof HTMLElement && event.target.closest("[data-tour-bar]"))) release(); };
    window.addEventListener("wheel", release, { passive: true }); window.addEventListener("touchmove", release, { passive: true }); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("wheel", release); window.removeEventListener("touchmove", release); window.removeEventListener("keydown", onKey); };
  }, [active, follow]);

  const go = (i: number) => { setIndex(Math.min(Math.max(i, 0), TOUR.length - 1)); setPaused(false); };
  const start = () => { setIndex(0); setPaused(false); setFollow(true); setActive(true); };
  const refollow = () => { if (follow) { setFollow(false); return; } setFollow(true); scrollToStop(index); };
  const button = "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-teal-soft hover:text-teal-deep";

  return (
    <div data-tour-bar className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex flex-col items-center gap-2 px-3">
      {active && muted && (
        <p data-tour-caption className="pointer-events-auto max-w-2xl rounded-2xl border border-ink-line bg-surface/95 px-4 py-2.5 text-sm leading-relaxed text-ink-soft shadow-card backdrop-blur">{stop.say}</p>
      )}
      {!active ? (
        <button type="button" data-tour-start onClick={start} className="btn-primary pointer-events-auto shadow-card"><Headphones className="h-4 w-4" aria-hidden="true" />Listen to this page</button>
      ) : (
        <div role="group" aria-label="Narrated tour of this page" className="pointer-events-auto relative flex max-w-full items-center gap-1 overflow-hidden rounded-full border border-ink-line bg-surface/95 py-1.5 pl-2 pr-2 shadow-card backdrop-blur">
          <span className="brand-bar absolute inset-x-0 bottom-0 origin-left" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
          <button type="button" className={button} onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous part"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" data-tour-play className={`${button} border border-ink-line`} onClick={() => setPaused((v) => !v)} aria-label={paused ? "Resume the explanation" : "Pause the explanation"}>
            {paused ? <Play className="h-4 w-4 translate-x-px" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button type="button" className={button} onClick={() => go(index + 1)} disabled={index === TOUR.length - 1} aria-label="Next part"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          <p data-tour-label className="min-w-0 truncate px-2 text-sm text-ink" aria-live="polite"><span className="font-mono text-xs text-ink-mute">{index + 1} / {TOUR.length}</span> <span className="font-semibold">{stop.label}</span></p>
          <button type="button" data-tour-mute className={`${button} ${muted ? "bg-teal-soft text-teal-deep" : ""}`} onClick={() => setMuted((v) => !v)} aria-pressed={muted} title={muted ? "Turn the voice back on" : "Mute the voice (the words are shown instead)"}>
            {muted ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}<span className="sr-only">Mute the voice</span>
          </button>
          <button type="button" data-tour-follow onClick={refollow} aria-pressed={follow} title={follow ? "The page scrolls with the voice. Scroll by hand to take over." : "Scroll the page with the voice again"}
            className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${follow ? "bg-teal-soft text-teal-deep" : "text-ink-mute hover:bg-teal-soft hover:text-teal-deep"}`}>
            <MoveVertical className="h-4 w-4" aria-hidden="true" /><span className="hidden sm:inline">Auto-scroll {follow ? "on" : "off"}</span><span className="sr-only sm:hidden">Auto-scroll</span>
          </button>
          <button type="button" data-tour-close className={button} onClick={() => setActive(false)} aria-label="End the explanation"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
