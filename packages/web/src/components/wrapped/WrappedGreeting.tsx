// The Wrapped greeting: the member's year as a closed game box on the table
// ("Ann — 2026 Edition"); opening it lifts the lid and starts the story. "Later" puts it off; the
// server brings it back on the next visit a couple more times.

import "./fonts.ts";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../ui/Button.tsx";
import { TableStage } from "./scenes/stage.tsx";
import { WrappedExperience } from "./WrappedExperience.tsx";
import { wrappedArt } from "./wrapped-art.ts";
import "./wrapped.css";
import { chapterVars } from "./wrapped-theme.ts";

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
  const [opening, setOpening] = useState(false);
  const reduced = useReducedMotion();
  if (playing) return <WrappedExperience year={year} onClose={onDone} />;

  const rise = (delay: number) => ({
    initial: reduced ? { opacity: 0 } : { opacity: 0, y: 24 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.7, delay: reduced ? 0 : delay, ease: [0.22, 1, 0.36, 1] as const },
  });

  // "Let's go" lifts the lid first; the story starts once it's off.
  const open = () => {
    onStart();
    setOpening(true);
    window.setTimeout(() => setPlaying(true), reduced ? 0 : 750);
  };
  const lid = wrappedArt("box-lid");

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Board Games Wrapped ${year}`}
      className="wr-root fixed inset-0 z-takeover flex flex-col items-center justify-center overflow-hidden px-6 text-center"
      style={chapterVars("intro")}
    >
      <TableStage chapter="intro" />
      <div className="relative flex w-full max-w-xl flex-col items-center gap-6">
        {/* The closed box, its lid printed with the member's edition. */}
        <motion.div {...rise(0)} className="relative aspect-[4/3] w-full max-w-xs sm:max-w-sm">
          <motion.div
            className={`absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-card-xl px-6 ${lid ? "" : "wr-box"}`}
            style={
              lid ? { backgroundImage: `url(${lid})`, backgroundSize: "100% 100%" } : undefined
            }
            animate={
              opening && !reduced
                ? { y: [0, -20, -320], rotate: [0, -2, -12], opacity: [1, 1, 0] }
                : {}
            }
            transition={{ duration: 0.75, times: [0, 0.3, 1], ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="text-2xs font-bold uppercase tracking-eyebrow text-[color:var(--wr-gold-hi)] sm:text-xs">
              Board Games Wrapped
            </div>
            <div className="font-headline text-4xl font-bold leading-tight text-fg-strong sm:text-5xl">
              {firstName ?? "Your year"}
            </div>
            <div className="font-headline text-xl italic text-[color:var(--wr-gold)] sm:text-2xl">
              {year} Edition
            </div>
          </motion.div>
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
            disabled={opening}
            onClick={open}
          >
            Open the box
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
