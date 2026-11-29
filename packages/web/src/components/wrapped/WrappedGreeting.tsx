// The Wrapped greeting: a full-screen cover ("your year is ready") that
// becomes the story when the member starts it. "Later" puts it off; the
// server brings it back on the next visit a couple more times.

import "./fonts.ts";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../ui/Button.tsx";
import { WrappedExperience } from "./WrappedExperience.tsx";
import { chapterVars, WASH } from "./wrapped-theme.ts";

export function WrappedGreeting({
  year,
  firstName,
  onStart,
  onLater,
  onDone,
}: {
  year: number;
  firstName: string | null;
  /** The member pressed Start (ack "cta"). */
  onStart: () => void;
  /** The member put it off (ack "later"). */
  onLater: () => void;
  /** The story was closed after starting. */
  onDone: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const reduced = useReducedMotion();
  if (playing) return <WrappedExperience year={year} onClose={onDone} />;

  const rise = (delay: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay: reduced ? 0 : delay, ease: [0.22, 1, 0.36, 1] as const },
  });

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Board Games Wrapped ${year}`}
      className="fixed inset-0 z-takeover flex flex-col items-center justify-center overflow-hidden bg-surface-950 px-6 text-center"
      style={chapterVars("intro")}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0" style={WASH} />
      <div className="relative flex max-w-xl flex-col items-center gap-6">
        <motion.div
          {...rise(0)}
          className="text-sm font-semibold uppercase tracking-eyebrow text-[color:var(--wr-a)]"
        >
          Board Games Wrapped
        </motion.div>
        <motion.div
          {...rise(0.1)}
          className="font-headline text-8xl font-bold leading-none text-fg-strong sm:text-9xl"
        >
          {year}
        </motion.div>
        <motion.p
          {...rise(0.25)}
          className="font-headline text-2xl text-fg-primary text-balance sm:text-3xl"
        >
          {firstName ? `${firstName}, your` : "Your"} year at the table is ready.
        </motion.p>
        <motion.p {...rise(0.35)} className="text-base text-fg-secondary text-pretty">
          The nights, the votes, the wins, the rivals — and how the whole group did. Tap through at
          your own pace.
        </motion.p>
        <motion.div {...rise(0.5)} className="flex flex-wrap justify-center gap-2">
          <Button
            variant="primary"
            size="lg"
            shape="pill"
            autoFocus
            onClick={() => {
              onStart();
              setPlaying(true);
            }}
          >
            Let's go
          </Button>
          <Button variant="ghost" size="lg" shape="pill" onClick={onLater}>
            Later
          </Button>
        </motion.div>
      </div>
    </div>,
    document.body,
  );
}
