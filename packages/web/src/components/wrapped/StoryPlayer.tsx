// The Wrapped story player: full screen, one slide at a time, segmented
// progress along the top. Tap the right of the screen (or →, Space) for the
// next slide and the left (←) for the previous one; swipe does the same; hold
// to pause; Esc closes. Slides move on by themselves after their time; the
// closing card waits. The player reports how far the member got so the story
// resumes there next time.

import "./fonts.ts";
import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PauseIcon, PlayIcon, XIcon } from "../icons";
import { Button } from "../ui/Button.tsx";
import { SlideView } from "./Slides.tsx";
import { downloadShareCard, shareCardBlob, shareSupported } from "./share-card.ts";
import { chapterVars, slideDuration, WASH } from "./wrapped-theme.ts";

export type StoryPlayerProps = {
  story: WrappedStory;
  /** Slide to open on (the resume point). */
  startAt?: number;
  onClose: () => void;
  /** Called on every slide change; `finished` once the last slide is reached. */
  onProgress?: (slide: number, finished: boolean) => void;
  /** The member saved or shared their card. */
  onShared?: () => void;
  /** Admin preview: a label in the corner, no progress reported. */
  previewLabel?: string;
};

const HOLD_MS = 220;
const SWIPE_PX = 50;

/** Elapsed share of the current slide, paused while `paused`. */
function useSlideClock(
  index: number,
  duration: number | null,
  paused: boolean,
  onDone: () => void,
) {
  const [progress, setProgress] = useState(0);
  const elapsed = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;
  // A new slide restarts the clock (reset during render, not in an effect).
  const [clockFor, setClockFor] = useState(index);
  if (clockFor !== index) {
    setClockFor(index);
    elapsed.current = 0;
    setProgress(0);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: the loop ends at 100 %, so every new slide must start it again
  useEffect(() => {
    if (duration === null || paused) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last;
      last = now;
      const p = Math.min(1, elapsed.current / duration);
      setProgress(p);
      if (p >= 1) {
        done.current();
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, paused, index]);
  return duration === null ? 1 : progress;
}

export function StoryPlayer({
  story,
  startAt = 0,
  onClose,
  onProgress,
  onShared,
  previewLabel,
}: StoryPlayerProps) {
  const slides = story.slides;
  const last = slides.length - 1;
  const [index, setIndex] = useState(() => Math.max(0, Math.min(startAt, last)));
  const [dir, setDir] = useState(1);
  const [held, setHeld] = useState(false);
  const [hidden, setHidden] = useState(false);
  const reduced = useReducedMotion();
  const slide = slides[index] as WrappedSlide;

  const go = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(next, last));
      if (clamped === index) return;
      setDir(clamped > index ? 1 : -1);
      setIndex(clamped);
    },
    [index, last],
  );

  const report = useRef(onProgress);
  report.current = onProgress;
  useEffect(() => {
    report.current?.(index, index === last);
  }, [index, last]);

  // The tab in the background pauses the story.
  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // The page behind doesn't scroll while the story is up.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        go(index + 1);
      } else if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, onClose]);

  const progress = useSlideClock(index, slideDuration(slide), held || hidden, () => go(index + 1));

  // Tap / hold / swipe on the stage.
  const press = useRef<{ x: number; y: number; at: number; timer: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    const timer = window.setTimeout(() => setHeld(true), HOLD_MS);
    press.current = { x: e.clientX, y: e.clientY, at: Date.now(), timer };
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p) return;
    window.clearTimeout(p.timer);
    const wasHold = Date.now() - p.at >= HOLD_MS;
    setHeld(false);
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(dy)) {
      go(index + (dx < 0 ? 1 : -1));
      return;
    }
    if (dy > SWIPE_PX * 2 && Math.abs(dy) > Math.abs(dx)) {
      onClose();
      return;
    }
    if (wasHold) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    go(index + (e.clientX - rect.left < rect.width / 3 ? -1 : 1));
  };
  const onPointerCancel = () => {
    if (press.current) window.clearTimeout(press.current.timer);
    press.current = null;
    setHeld(false);
  };

  const variants = reduced
    ? { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        enter: (d: number) => ({ opacity: 0, x: d * 60, scale: 0.98 }),
        center: { opacity: 1, x: 0, scale: 1 },
        exit: (d: number) => ({ opacity: 0, x: d * -60, scale: 0.98 }),
      };

  const style: CSSProperties = { ...chapterVars(slide.chapter) };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Board Games Wrapped ${story.year}`}
      className="fixed inset-0 z-takeover flex flex-col overflow-hidden bg-surface-950 text-fg-primary"
      style={style}
    >
      {/* The chapter wash crossfades as chapters change. */}
      <AnimatePresence initial={false}>
        <motion.div
          key={slide.chapter}
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={WASH}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
        />
      </AnimatePresence>

      {/* Progress + controls */}
      <div className="relative z-raised flex flex-col gap-3 px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex gap-1" aria-hidden>
          {slides.map((s, i) => (
            <div key={s.id} className="h-1 flex-1 overflow-hidden rounded-full bg-fill-strong">
              <div
                className="h-full rounded-full bg-fg-strong"
                style={{ width: `${i < index ? 100 : i === index ? progress * 100 : 0}%` }}
              />
            </div>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="truncate text-xs font-semibold uppercase tracking-eyebrow text-fg-secondary">
            <span className="hidden sm:inline">Board Games </span>Wrapped {story.year}
            {previewLabel && (
              <span className="ml-2 text-[color:var(--wr-a)]">· {previewLabel}</span>
            )}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              shape="pill"
              aria-label={held ? "Resume" : "Pause"}
              onClick={() => setHeld((h) => !h)}
            >
              {held ? <PlayIcon className="h-4 w-4" /> : <PauseIcon className="h-4 w-4" />}
            </Button>
            <Button variant="ghost" size="sm" shape="pill" aria-label="Close" onClick={onClose}>
              <XIcon className="h-5 w-5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Stage */}
      <div
        className="relative min-h-0 flex-1 touch-none select-none"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onPointerLeave={onPointerCancel}
      >
        <AnimatePresence initial={false} custom={dir} mode="wait">
          <motion.div
            key={slide.id}
            custom={dir}
            variants={variants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: reduced ? 0.2 : 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-0 overflow-y-auto"
          >
            {slide.kind === "summary" ? (
              <SummaryStage
                story={story}
                slide={slide}
                onReplay={() => go(0)}
                onClose={onClose}
                onShared={onShared}
              />
            ) : (
              <SlideView slide={slide} story={story} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <p className="sr-only" aria-live="polite">
        {`Slide ${index + 1} of ${slides.length}. ${"headline" in slide ? slide.headline : ""}`}
      </p>
      <div className="relative z-raised flex justify-center pb-[max(0.75rem,env(safe-area-inset-bottom))] text-2xs text-fg-muted">
        {index + 1} / {slides.length}
        <span className="hidden sm:inline">&nbsp;· ← → to move, hold to pause, Esc to close</span>
      </div>
    </div>,
    document.body,
  );
}

function SummaryStage({
  story,
  slide,
  onReplay,
  onClose,
  onShared,
}: {
  story: WrappedStory;
  slide: Extract<WrappedSlide, { kind: "summary" }>;
  onReplay: () => void;
  onClose: () => void;
  onShared?: () => void;
}) {
  const [busy, setBusy] = useState<"save" | "share" | null>(null);
  const [failed, setFailed] = useState(false);
  const run = async (what: "save" | "share") => {
    setBusy(what);
    setFailed(false);
    try {
      const blob = await shareCardBlob(story, slide);
      if (what === "share") {
        const file = new File([blob], `board-games-wrapped-${story.year}.png`, {
          type: "image/png",
        });
        await navigator.share({ files: [file], title: `Board Games Wrapped ${story.year}` });
      } else {
        downloadShareCard(blob, story.year);
      }
      onShared?.();
    } catch (err) {
      // Closing the share sheet is not a failure.
      if (!(err instanceof DOMException && err.name === "AbortError")) setFailed(true);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 px-4 py-4 sm:gap-5 sm:px-5 sm:py-16">
      <SlideView slide={slide} story={story} />
      <div className="flex flex-wrap justify-center gap-2">
        <Button
          variant="primary"
          shape="pill"
          loading={busy === "save"}
          onClick={() => run("save")}
        >
          Save image
        </Button>
        {shareSupported() && (
          <Button
            variant="secondary"
            shape="pill"
            loading={busy === "share"}
            onClick={() => run("share")}
          >
            Share
          </Button>
        )}
        <Button variant="ghost" shape="pill" onClick={onReplay}>
          Watch again
        </Button>
        <Button variant="ghost" shape="pill" onClick={onClose}>
          Done
        </Button>
      </div>
      {failed && (
        <p className="text-sm text-fg-secondary">The image couldn't be made — try again.</p>
      )}
    </div>
  );
}
