import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import {
  AnalysisIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  MenuIcon,
  PauseIcon,
  PlayIcon,
  RestartIcon,
  UsersIcon,
} from "../icons";
import type { MoveNav } from "./move-nav";
import { useHoldRepeat } from "./useHoldRepeat";

// ── The phone bar ────────────────────────────────────────────────────────
//
// One row of five big buttons pinned to the bottom of every game on a phone
// (below `lg`), the same five in every game — lichess-mobile style. Two sets,
// one per mode, fixed in `PHONE_BAR_SLOTS`:
//
//   live    ☰ Menu · side panel (players / score) · History · ‹ · ›
//   review  ☰ Menu · Analysis · ↻ Play again (▶ Autoplay) · ‹ · ›
//
// After a game the review's middle button is what you'd do next — play again
// (or rematch); a replay with nothing to play again plays the moves through,
// and says so ("Autoplay", never a bare "Play" that reads as a new game).
//
// A slot with nothing behind it stays in place, disabled: the bar never
// reflows, so a thumb learns where "back a move" is once for every game.

export type PhoneBarMode = "live" | "review";

type SlotId = "menu" | "left" | "history" | "analysis" | "play" | "back" | "forward";

/** The slot order per mode — the one place it is written. */
const PHONE_BAR_SLOTS: Record<PhoneBarMode, readonly SlotId[]> = {
  live: ["menu", "left", "history", "back", "forward"],
  review: ["menu", "analysis", "play", "back", "forward"],
};

export interface PhoneBarProps {
  mode: PhoneBarMode;
  nav: MoveNav;
  onMenu: () => void;
  /** Live: the left rail (players, score…) — its label, or null when the game has none. */
  left: { label: string; onOpen: () => void } | null;
  /** Live: the History rail. Review: the Analysis rail. Null when there is none. */
  panel: { label: string; onOpen: () => void } | null;
  /** The menu has something that needs a look (a game-over action). */
  menuDot?: boolean;
  /** Review: play again / rematch — takes the middle slot over autoplay. */
  again?: { label: string; onSelect: () => void } | null;
}

export function PhoneBar({ mode, nav, onMenu, left, panel, menuDot, again }: PhoneBarProps) {
  const stepOff = nav.disabled === true || nav.count === 0;
  // A hold stops the moment its button runs out of steps.
  const back = useHoldRepeat(
    () => nav.step(-1),
    () => nav.go(0),
    !stepOff && nav.index > 0,
  );
  const forward = useHoldRepeat(
    () => nav.step(1),
    () => nav.go(nav.count),
    !stepOff && nav.index < nav.count,
  );

  const slot = (id: SlotId): ReactNode => {
    switch (id) {
      case "menu":
        return (
          <BarButton
            key={id}
            id={id}
            label="Menu"
            icon={<MenuIcon />}
            onClick={onMenu}
            dot={menuDot}
          />
        );
      case "left":
        return (
          <BarButton
            key={id}
            id={id}
            label={left?.label ?? "Players"}
            icon={<UsersIcon className="h-5 w-5" />}
            onClick={left?.onOpen}
            disabled={!left}
          />
        );
      case "history":
      case "analysis":
        return (
          <BarButton
            key={id}
            id={id}
            label={panel?.label ?? (id === "history" ? "History" : "Analysis")}
            icon={id === "history" ? <ListIcon /> : <AnalysisIcon />}
            onClick={panel?.onOpen}
            disabled={!panel}
          />
        );
      case "play":
        if (again)
          return (
            <BarButton
              key={id}
              id={id}
              label={again.label}
              icon={<RestartIcon className="h-5 w-5" />}
              onClick={again.onSelect}
              tone="accent"
            />
          );
        return (
          <BarButton
            key={id}
            id={id}
            label={nav.playing ? "Pause" : "Autoplay"}
            icon={
              nav.playing ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />
            }
            onClick={nav.togglePlay}
            disabled={!nav.togglePlay || stepOff}
          />
        );
      case "back":
        return (
          <BarButton
            key={id}
            id={id}
            label="Back"
            icon={<ChevronLeftIcon className="h-6 w-6" />}
            disabled={stepOff || nav.index <= 0}
            hold={back}
          />
        );
      case "forward":
        return (
          <BarButton
            key={id}
            id={id}
            label={nav.live === false ? "Live" : "Forward"}
            icon={<ChevronRightIcon className="h-6 w-6" />}
            disabled={stepOff || nav.index >= nav.count}
            dot={nav.unseen === true}
            hold={forward}
          />
        );
    }
  };

  return (
    <nav
      aria-label="Game controls"
      data-testid="phone-bar"
      data-mode={mode}
      className="grid h-phone-bar shrink-0 grid-cols-5 border-t border-line bg-surface-950 pb-safe"
    >
      {PHONE_BAR_SLOTS[mode].map(slot)}
    </nav>
  );
}

/** One cell of a phone bar: icon over label. Also the game-over screen's bar. */
export function BarButton({
  id,
  label,
  icon,
  onClick,
  disabled,
  dot,
  hold,
  tone = "plain",
}: {
  id: string;
  label: string;
  icon: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  dot?: boolean;
  hold?: ReturnType<typeof useHoldRepeat>;
  /** "accent": the screen's main action (Play Again). */
  tone?: "plain" | "accent";
}) {
  const off = disabled || (!onClick && !hold);
  return (
    // biome-ignore lint/correctness/noRestrictedElements: a bar cell (icon over label, press-and-hold) — no Button shape fits
    <button
      type="button"
      data-slot={id}
      aria-label={label}
      disabled={off}
      {...(hold && !off ? hold : { onClick })}
      className={cn(
        "relative flex min-w-0 touch-manipulation select-none flex-col items-center justify-center gap-0.5",
        tone === "accent" ? "text-accent-300" : "text-fg-secondary",
        "transition-colors active:bg-fill disabled:text-fg-disabled",
        "focus:outline-none focus-visible:bg-fill",
      )}
    >
      <span className="relative flex h-6 items-center justify-center">
        {icon}
        {dot && !off && (
          <span
            aria-hidden="true"
            className="absolute -right-1.5 -top-0.5 h-2 w-2 rounded-full bg-accent-400"
          />
        )}
      </span>
      <span className="max-w-full truncate px-1 text-2xs leading-none">{label}</span>
    </button>
  );
}
