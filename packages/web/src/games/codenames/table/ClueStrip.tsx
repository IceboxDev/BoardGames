import { formatClueCount } from "@boardgames/core/games/codenames/clue-rules";
import type { ReactNode } from "react";
import { PinIcon } from "../../../components/icons";
import { Button, Chip, MicroLabel } from "../../../components/ui";
import { TONE_TEXT } from "../../../components/ui/tones";
import { cn } from "../../../lib/cn";
import type { StripClue } from "./table-logic";

// The strip between the turn header and the board — one fixed height for the
// viewer's whole game, so the board below never moves.
//
// Shared by Codenames and Duet. Left: the viewer's (team's) clues, oldest first.
//   - Operatives ("pin"): tap a clue to arm it, then tap cards to pin it on
//     them as a sticky note — CSI-style working-out the team's operatives see,
//     on any turn. Tap it again, Done, or Esc to stop.
//   - Spymasters ("owed"): each clue says how many of the cards it meant are
//     still face down; tap one to outline those cards on the board — what
//     the team's extra (+1) guess could still be spent on.
//   - Spectators: no clues, only the score.
// Right, below the wide layout (where the Teams rail is a sheet away): the
// score — the race that decides whether to take the extra guess or stop.

export type ClueStripMode = "pin" | "owed" | "watch";

function ClueChip({
  clue,
  mode,
  selected,
  enabled,
  onSelect,
}: {
  clue: StripClue;
  mode: ClueStripMode;
  selected: boolean;
  enabled: boolean;
  onSelect: () => void;
}) {
  const word = clue.word.toUpperCase();
  const count = formatClueCount(clue.count);
  const owed = clue.owed;
  const title =
    mode === "pin"
      ? `${word} ${count}: ${clue.found} found on its turn${clue.pinned > 0 ? `, pinned on ${clue.pinned} card${clue.pinned === 1 ? "" : "s"}` : ""} — tap, then tap cards to pin it`
      : owed === null
        ? `${word} ${count}: you didn't mark what it meant`
        : owed.length === 0
          ? `${word} ${count}: everything it meant is found`
          : `${word} ${count}: ${owed.length} of the cards it meant still face down — tap to see them`;
  return (
    <Chip
      size="xs"
      tone="amber"
      pressed={selected}
      disabled={!enabled || (mode === "owed" && (owed === null || owed.length === 0))}
      onClick={onSelect}
      title={title}
      className="shrink-0 font-black uppercase tracking-pill"
    >
      {clue.word}
      <span className="tabular-nums text-fg-muted">{count}</span>
      {mode === "pin" && clue.found > 0 && (
        <span className={cn("tabular-nums", TONE_TEXT.emerald)}>{clue.found}✓</span>
      )}
      {mode === "owed" && owed !== null && owed.length > 0 && (
        <span className="rounded-full bg-cn-note px-1 tabular-nums text-cn-note-ink">
          {owed.length}
        </span>
      )}
    </Chip>
  );
}

/** One side's count in the strip's score slot: a dot, a name, a number. */
export function ScorePill({
  dotClass,
  label,
  labelClass,
  value,
  active = false,
  title,
}: {
  dotClass: string;
  label: string;
  labelClass: string;
  value: number | string;
  /** Its turn now: ringed; otherwise slightly dimmed. */
  active?: boolean;
  title: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "flex h-6 items-center gap-1.5 rounded-full bg-fill px-2 text-3xs font-black uppercase tracking-pill",
        active ? "ring-1 ring-fg-strong/40" : "opacity-80",
      )}
    >
      <span className={cn("h-2 w-2 rounded-full", dotClass)} aria-hidden />
      <span className={labelClass}>{label}</span>
      <span className="text-xs tabular-nums text-fg-strong">{value}</span>
    </span>
  );
}

export function ClueStrip({
  mode,
  clues,
  selected,
  onSelect,
  enabled,
  score,
  owedWords,
  ownLabel = "Our clues",
}: {
  mode: ClueStripMode;
  clues: readonly StripClue[];
  /** The armed (pin) or opened (owed) clue's turn, or null. */
  selected: number | null;
  onSelect: (turn: number | null) => void;
  enabled: boolean;
  /** The race at a glance, shown below the wide layout only (the rail has it there). */
  score: ReactNode;
  /** Owed mode: the opened clue's face-down targets, as words. */
  owedWords?: readonly string[];
  /** The strip's caption ("Our clues"; Duet's "Your clues"). */
  ownLabel?: string;
}) {
  const open = clues.find((c) => c.turn === selected);
  const label = mode === "watch" ? null : ownLabel;
  const empty =
    mode === "pin"
      ? "Your spymaster's clues land here — pin each to the cards you think it meant."
      : "Your clues land here — tap one later to see what it still owes.";

  // An armed clue takes the whole strip: the clue, what to do, Done. On a
  // phone the other chips and the score step aside so the instruction is
  // never scrolled out of sight.
  if (mode === "pin" && open) {
    return (
      <div className="flex h-9 shrink-0 items-center gap-2 px-1">
        <ClueChip
          clue={open}
          mode={mode}
          selected
          enabled={enabled}
          onSelect={() => onSelect(null)}
        />
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-fg-secondary">
          <PinIcon className="h-3.5 w-3.5 shrink-0 text-cn-note" />
          <span className="truncate">
            <span className="sm:hidden">Tap the cards it meant</span>
            <span className="max-sm:hidden">
              Tap the cards you think {open.word.toUpperCase()} meant — a note sticks on each
            </span>
          </span>
        </span>
        <Button size="xs" variant="secondary" onClick={() => onSelect(null)} className="shrink-0">
          Done
        </Button>
        <div className="flex shrink-0 items-center gap-1.5 max-sm:hidden lg:hidden">{score}</div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-9 shrink-0 items-center gap-2 px-1",
        // A spectator's strip is only the score: on the wide layout the Teams rail has it.
        mode === "watch" && "lg:hidden",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto pr-4 [mask-image:linear-gradient(to_right,black_calc(100%-1rem),transparent)]">
        {label && <MicroLabel className="shrink-0 max-sm:hidden">{label}</MicroLabel>}
        {mode === "pin" && clues.length > 0 && (
          // On a phone the caption gives way to the chips; the pin says what they are for.
          <span
            title="Tap a clue, then the cards you think it meant"
            className="shrink-0 sm:hidden"
          >
            <PinIcon className="h-3.5 w-3.5 text-cn-note" />
          </span>
        )}
        {mode !== "watch" && clues.length === 0 && (
          <span className="truncate text-3xs text-fg-muted">{empty}</span>
        )}
        {mode !== "watch" &&
          clues.map((clue) => (
            <ClueChip
              key={clue.turn}
              clue={clue}
              mode={mode}
              selected={clue.turn === selected}
              enabled={enabled}
              onSelect={() => onSelect(clue.turn === selected ? null : clue.turn)}
            />
          ))}
        {mode === "owed" && open && owedWords && owedWords.length > 0 && (
          <span className="shrink-0 text-3xs text-fg-secondary">
            still owes{" "}
            <span className="font-black uppercase tracking-pill text-fg-strong">
              {owedWords.join(" · ")}
            </span>
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5 lg:hidden">{score}</div>
    </div>
  );
}
