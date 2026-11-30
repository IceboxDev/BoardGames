import type { ReactNode } from "react";
import type { GameMenuItem } from "../game-layout/GameMenu";
import { playbackNav } from "../game-layout/move-nav";
import { PhoneBarDock } from "../game-layout/PhoneBarDock";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import type { ReplayPlayback } from "./useReplayPlayback";

// ── ReplayControls ───────────────────────────────────────────────────────
//
// The shared transport bar for every game replay: first / prev / play-pause /
// next / last, a scrubber, the step counter, and a speed picker. Pairs with
// `useReplayPlayback`, which owns the step/play/speed state. Lost Cities and
// Exploding Kittens (and any future replay) render this instead of
// re-implementing the same six buttons + slider + select — previously a
// byte-for-byte copy down to the `!important` red Pause override.
//
// On a phone (below `lg`) the buttons and the speed picker give way to the
// phone bar (`ReplayDock`): only the caption, the scrubber and the counter
// stay here.

/** Phone-only: the transport's buttons live in the bar there. */
const WIDE_ONLY = "hidden lg:inline-flex";

const SPEEDS = [
  { ms: 1000, label: "1s" },
  { ms: 500, label: "0.5s" },
  { ms: 250, label: "0.25s" },
  { ms: 100, label: "0.1s" },
] as const;

type ReplayControlsProps = {
  playback: ReplayPlayback;
  /** Caption above the transport — typically the current step's description. */
  description?: string;
  className?: string;
};

export function ReplayControls({ playback, description, className = "" }: ReplayControlsProps) {
  const { stepIndex, stepCount, playing, speed, setSpeed, play, stop, goTo, isFirst, isLast } =
    playback;
  const last = Math.max(0, stepCount - 1);

  const outer = ["flex shrink-0 flex-col gap-1.5", className].filter(Boolean).join(" ");

  return (
    <div className={outer}>
      {description != null && (
        <p className="truncate px-2 text-center text-2xs text-fg-secondary" title={description}>
          {description}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          variant="ghost"
          size="xs"
          className={WIDE_ONLY}
          onClick={() => goTo(0)}
          disabled={isFirst}
          title="First"
        >
          ⟨⟨
        </Button>
        <Button
          variant="secondary"
          size="sm"
          className={WIDE_ONLY}
          onClick={() => goTo(stepIndex - 1)}
          disabled={isFirst}
        >
          Prev
        </Button>
        {playing ? (
          <Button variant="danger" size="sm" className={WIDE_ONLY} onClick={stop}>
            Pause
          </Button>
        ) : (
          <Button
            variant="primary"
            size="sm"
            className={WIDE_ONLY}
            onClick={play}
            disabled={isLast}
          >
            Play
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          className={WIDE_ONLY}
          onClick={() => goTo(stepIndex + 1)}
          disabled={isLast}
        >
          Next
        </Button>
        <Button
          variant="ghost"
          size="xs"
          className={WIDE_ONLY}
          onClick={() => goTo(last)}
          disabled={isLast}
          title="Last"
        >
          ⟩⟩
        </Button>
        {/* biome-ignore lint/correctness/noRestrictedElements: range slider — no ui Slider primitive exists (2 call sites app-wide) */}
        <input
          type="range"
          min={0}
          max={last}
          value={stepIndex}
          onChange={(e) => goTo(Number(e.target.value))}
          aria-label="Replay position"
          className="h-1.5 min-w-[8rem] flex-1 accent-accent-500"
        />
        <span className="min-w-[4rem] text-right text-xs tabular-nums text-fg-muted">
          {stepIndex} / {last}
        </span>
        <Select
          block={false}
          size="sm"
          className={WIDE_ONLY}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          aria-label="Playback speed"
        >
          {SPEEDS.map((s) => (
            <option key={s.ms} value={s.ms}>
              {s.label}
            </option>
          ))}
        </Select>
      </div>
    </div>
  );
}

/** The replay speeds as the ☰ menu's `view` rows (the speed picker on a phone). */
export function replaySpeedItems(playback: ReplayPlayback): GameMenuItem[] {
  return SPEEDS.map((s) => ({
    id: `speed-${s.ms}`,
    label: `Speed ${s.label} a step`,
    group: "view" as const,
    pressed: playback.speed === s.ms,
    onSelect: () => playback.setSpeed(s.ms),
  }));
}

/**
 * The phone bar for a replay on `useReplayPlayback`: ‹ › ▶ drive the
 * playback, the speeds sit in the ☰ sheet after the replay's own `menu`
 * (Back to history…). Nothing on a wide screen.
 */
export function ReplayDock({
  playback,
  menu = [],
  panel,
}: {
  playback: ReplayPlayback;
  menu?: readonly GameMenuItem[];
  panel?: { label: string; content: ReactNode };
}) {
  return (
    <PhoneBarDock
      mode="review"
      nav={playbackNav(playback)}
      menu={[...menu, ...replaySpeedItems(playback)]}
      panel={panel}
    />
  );
}
