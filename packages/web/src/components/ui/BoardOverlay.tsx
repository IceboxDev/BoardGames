import { AnimatePresence, motion } from "framer-motion";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";

// ── BoardOverlay ─────────────────────────────────────────────────────────
//
// The peek-capable in-board overlay primitive — the shared shell behind the
// game "discussion / choice" overlays (Sky Team briefing, Parks passion pick)
// that keep the board mounted underneath so the player never leaves it.
//
// Owns: the portal into #app-main (so it fills the content area below the
// sticky nav), the blurred backdrop, the floating "peek" toggle that hides the
// overlay to study the board and brings it back, Escape-to-peek, and the
// `z-overlay` stacking layer. Game-flavored chrome (backdrop tint, toggle
// color, and the panel itself) is supplied by the caller — the panel is
// `children`.
//
// This is deliberately NOT `Modal`. Modal is a body-portaled, focus-trapping
// dialog with surface chrome; a board overlay is content-area-portaled, has no
// "close" (the player must act, or peek), and wraps full-bleed game art.
// Merging the two would bloat both — so the four true dialogs use `Modal`, and
// these two peek overlays use this.

type BoardOverlayProps = {
  /** Toggle copy while the overlay is shown (the "hide" action). */
  hideLabel: string;
  hideIcon?: ReactNode;
  /** Toggle copy while the overlay is hidden (the "show" action). */
  showLabel: string;
  showIcon?: ReactNode;
  /** Backdrop tint (game-flavored), e.g. "bg-surface-950/70". */
  backdropClassName?: string;
  /** Floating toggle button color (game-flavored). */
  toggleClassName?: string;
  children: ReactNode;
};

export function BoardOverlay({
  hideLabel,
  hideIcon,
  showLabel,
  showIcon,
  backdropClassName = "bg-surface-950/70",
  toggleClassName = "border-line-strong bg-surface-800 hover:bg-surface-700",
  children,
}: BoardOverlayProps) {
  const [hidden, setHidden] = useState(false);

  // Escape toggles the peek so keyboard users can drop the overlay to study the
  // board (and bring it back) without reaching for the floating button.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setHidden((h) => !h);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Portal into <main> (not body) so the overlay sits below the sticky nav and
  // fills exactly the content area (#app-main is position:relative). Outside
  // the app layout (dev previews, tests) it covers the viewport instead —
  // never nothing, since the player must be able to answer.
  if (typeof document === "undefined") return null;
  const main = document.getElementById("app-main");
  const target = main ?? document.body;

  return createPortal(
    // The layer lets clicks through: while peeking, the player can use the board
    // (switch views, read a card) with only the toggle floating above it.
    <div className={`pointer-events-none inset-0 z-overlay ${main ? "absolute" : "fixed"}`}>
      <AnimatePresence>
        {!hidden && (
          <motion.div
            key="board-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            // Phones: the panel starts below the floating toggle, never under it.
            className={`pointer-events-auto absolute inset-0 flex items-center justify-center px-4 backdrop-blur-md max-lg:pb-4 max-lg:pt-16 ${backdropClassName}`}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating peek toggle — above the backdrop within the overlay layer so
          the player can drop the overlay to study the board, then restore it. */}
      {/* biome-ignore lint/correctness/noRestrictedElements: portal-internal floating overlay toggle */}
      <button
        type="button"
        onClick={() => setHidden((h) => !h)}
        title={hidden ? showLabel : hideLabel}
        // Pinned to the viewport (below the nav), not to the overlay's box: a
        // content area wider than the window must never push it off-screen.
        className={`pointer-events-auto fixed right-4 top-below-nav z-raised mt-4 flex max-w-[calc(100vw-2rem)] items-center gap-2 whitespace-nowrap rounded-full border-2 px-4 py-2 text-xs font-bold text-fg-strong shadow-lg transition hover:scale-105 ${toggleClassName}`}
      >
        <span className="text-base leading-none">{hidden ? showIcon : hideIcon}</span>
        <span>{hidden ? showLabel : hideLabel}</span>
      </button>
    </div>,
    target,
  );
}
