// The room every slide is played in: near-black, one warm light overhead, a
// faint board grid receding into the dark as the table, and fine grain over
// all of it. Only the low glow takes the chapter's colour, crossfading as
// rounds change. Nothing moves but the light's slow breathing (off under
// reduced motion).

import type { WrappedChapter } from "@boardgames/core/protocol";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export function TableStage({ chapter }: { chapter: WrappedChapter }) {
  const reduced = useReducedMotion();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="wr-room absolute inset-0" />
      <AnimatePresence initial={false}>
        <motion.div
          key={chapter}
          className="wr-room-tint absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
        />
      </AnimatePresence>
      <div className="wr-floor-wrap absolute inset-x-0 bottom-0 h-1/2">
        <div className="wr-floor absolute" />
      </div>
      <motion.div
        className="wr-light absolute inset-0"
        animate={reduced ? {} : { opacity: [0.85, 1, 0.85] }}
        transition={{ duration: 9, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }}
      />
      <div className="wr-grain absolute inset-0" />
    </div>
  );
}
