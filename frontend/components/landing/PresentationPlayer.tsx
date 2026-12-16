"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CHAPTERS, DECK_SLIDES, SLIDES } from "@/lib/presentation";

const SECONDS = 9;

// Narration: one pre-recorded clip per slide (public/audio/slides), generated offline from each slide's `say` text by scripts/narration.py.
const clip = (n: number) => `/audio/slides/slide-${String(n).padStart(2, "0")}.m4a`;

/** An auto-advancing, looping walkthrough of the key slides: plays like a video, with parts, captions and controls. */
export function PresentationPlayer() {
  const reduce = useReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [wantPlay, setWantPlay] = useState(false);
  const [inView, setInView] = useState(false);
  const [run, setRun] = useState(0);                 // restarts the progress bar
  const [voice, setVoice] = useState(false);         // narration is off until the visitor turns it on
  const [length, setLength] = useState(15);         // seconds of the current clip, for the progress bar
  const audio = useRef<HTMLAudioElement | null>(null);
  const playing = wantPlay && inView;
  const slide = SLIDES[index];
  const chapterStart = index === 0 || SLIDES[index - 1].chapter !== slide.chapter;

  const go = useCallback((next: number) => { setIndex((next + SLIDES.length) % SLIDES.length); setRun((r) => r + 1); }, []);

  useEffect(() => { if (!reduce) setWantPlay(true); }, [reduce]);       // autoplay only when motion is welcome
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.35 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const seconds = voice ? length : SECONDS;
  useEffect(() => {
    if (!playing) return;
    if (!voice) {
      const timer = window.setTimeout(() => go(index + 1), SECONDS * 1000);
      return () => window.clearTimeout(timer);
    }
    // With the voice on, the slide changes when its clip ends, not on the clock.
    const player = audio.current ?? (audio.current = new Audio());
    let done = false;
    let pause = 0;
    const advance = () => { if (done) return; done = true; pause = window.setTimeout(() => go(index + 1), 600); };
    const onMeta = () => { if (Number.isFinite(player.duration)) setLength(player.duration); };
    player.addEventListener("ended", advance);
    player.addEventListener("error", advance);
    player.addEventListener("loadedmetadata", onMeta, { once: true });
    if (!player.src.endsWith(clip(slide.n))) player.src = clip(slide.n);          // same clip: resume where it was paused
    player.play().catch(() => { setVoice(false); });                  // blocked or unavailable: fall back to the silent slideshow
    const safety = window.setTimeout(advance, 45000);
    return () => {
      done = true; window.clearTimeout(pause); window.clearTimeout(safety);
      player.removeEventListener("ended", advance); player.removeEventListener("error", advance); player.removeEventListener("loadedmetadata", onMeta);
      player.pause();
    };
  }, [playing, voice, index, slide.n, go]);
  useEffect(() => () => { audio.current?.pause(); }, []);
  useEffect(() => {                                                    // warm the next image once the slideshow is in use
    if (!playing && index === 0) return;
    const next = SLIDES[(index + 1) % SLIDES.length];
    const image = new window.Image(); image.src = `/images/slides/slide-${String(next.n).padStart(2, "0")}.webp`;
    if (voice) { const warm = new Audio(); warm.preload = "auto"; warm.src = clip(next.n); }
  }, [index, voice, playing]);

  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
    if (event.key === " " || event.key === "k") { event.preventDefault(); setWantPlay((v) => !v); }
  };
  const control = "flex h-8 w-8 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-teal-soft hover:text-teal-deep";

  return (
    <figure>
      <div ref={frame} tabIndex={0} onKeyDown={onKey} role="group" aria-roledescription="slideshow"
        aria-label={`Presentation walkthrough, ${SLIDES.length} slides. Space plays or pauses; arrow keys change slide. A voice explanation can be turned on below.`}
        className="relative aspect-video w-full overflow-hidden rounded-xl border border-ink-line bg-white">
        <AnimatePresence initial={false}>
          <motion.img key={slide.n} src={`/images/slides/slide-${String(slide.n).padStart(2, "0")}.webp`} width={1600} height={900} loading="lazy" decoding="async"
            alt={`Slide ${slide.n} of the presentation: ${slide.title}. ${slide.caption}`}
            className="absolute inset-0 h-full w-full object-contain"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6, ease: "easeInOut" }} />
        </AnimatePresence>
        <AnimatePresence>
          {chapterStart && playing && (
            <motion.div key={`chapter-${slide.chapter}-${run}`} aria-hidden="true" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 1, 0] }} exit={{ opacity: 0 }}
              transition={{ duration: 2.2, times: [0, 0.12, 0.78, 1] }} className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white/95">
              <div className="px-6 text-center">
                <p className="text-xs font-medium uppercase tracking-[0.2em] text-teal-deep">Part {slide.chapter + 1} of {CHAPTERS.length}</p>
                <p className="mt-2 font-serif text-xl font-semibold text-ink sm:text-3xl">{CHAPTERS[slide.chapter].title}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <button type="button" onClick={() => setWantPlay((v) => !v)} aria-label={wantPlay ? "Pause the walkthrough" : "Play the walkthrough"} className="absolute inset-0 flex items-center justify-center focus-visible:ring-inset">
          {!wantPlay && <span className="flex h-14 w-14 items-center justify-center rounded-full bg-ink/80 text-white"><Play className="h-6 w-6 translate-x-0.5" aria-hidden="true" /></span>}
        </button>
      </div>

      <ol className="mt-3 flex gap-1" aria-label="Slides in this walkthrough">
        {SLIDES.map((item, i) => (
          <li key={item.n} className={`flex-1 ${i > 0 && SLIDES[i - 1].chapter !== item.chapter ? "ml-1.5" : ""}`}>
            <button type="button" onClick={() => go(i)} aria-current={i === index ? "true" : undefined} aria-label={`Go to ${item.title} (slide ${item.n})`} title={item.title} className="group block w-full py-1.5">
              <span className="block h-1 overflow-hidden rounded-full bg-ink-line transition-colors group-hover:bg-teal/40">
                {i < index && <span className="block h-full w-full bg-teal" />}
                {i === index && (playing
                  ? <motion.span key={`${run}-${voice}-${length}`} className="block h-full bg-teal" initial={{ width: "0%" }} animate={{ width: "100%" }} transition={{ duration: seconds, ease: "linear" }} />
                  : <span className="block h-full w-full bg-teal/60" />)}
              </span>
            </button>
          </li>
        ))}
      </ol>

      <figcaption className="mt-2 flex items-start gap-4">
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => go(index - 1)} aria-label="Previous slide" className={control}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" onClick={() => setWantPlay((v) => !v)} aria-pressed={wantPlay} className={`${control} border border-ink-line`}>
            {wantPlay ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5 translate-x-px" aria-hidden="true" />}<span className="sr-only">{wantPlay ? "Pause" : "Play"}</span>
          </button>
          <button type="button" onClick={() => go(index + 1)} aria-label="Next slide" className={control}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          {(
            <button type="button" data-voice aria-pressed={voice} title={voice ? "Turn the voice explanation off" : "Listen to a voice explanation of each slide"}
              onClick={() => { if (!voice) { setWantPlay(true); setRun((r) => r + 1); } setVoice((v) => !v); }}
              className={`${control} ${voice ? "bg-teal-soft text-teal-deep" : ""}`}>
              {voice ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
              <span className="sr-only">Voice explanation</span>
            </button>
          )}
        </div>
        <div className="min-h-[4.75rem] min-w-0" aria-live={wantPlay ? "off" : "polite"}>
          <p className="text-xs text-ink-mute">Part {slide.chapter + 1} · {CHAPTERS[slide.chapter].title} · slide {slide.n} of {DECK_SLIDES}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-ink-soft"><span className="font-medium text-ink">{slide.title}.</span> {slide.caption}</p>
        </div>
      </figcaption>
    </figure>
  );
}
