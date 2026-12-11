import { type ClueCount, formatClueCount } from "@boardgames/core/games/codenames/clue-rules";
import type { LogAction, LogVariant } from "../../../components/action-log";

// The history rail's lines, shared by Codenames and Duet: a clue given, a card
// touched, the turn's end. Each game's mapper decides who and how a touch went;
// the wording, icons and tones are one.

/** How a touch went, for its icon and tone. */
export type TouchOutcome = "hit" | "bystander" | "opponent" | "assassin";

const TOUCH_ICON: Record<TouchOutcome, string> = {
  hit: "✓",
  bystander: "✗",
  opponent: "✗",
  assassin: "☠",
};

const TOUCH_VARIANT: Record<TouchOutcome, LogVariant> = {
  hit: "success",
  bystander: "neutral",
  opponent: "warning",
  assassin: "danger",
};

/** "Ada: OCEAN 2". */
export function clueLogEntry(who: string, clue: { word: string; count: ClueCount }): LogAction {
  return {
    key: "clue",
    icon: "🗝",
    variant: "action",
    spans: [
      `${who}: `,
      { text: `${clue.word.toUpperCase()} ${formatClueCount(clue.count)}`, bold: true },
    ],
  };
}

/** "Basil touched WHALE — an agent". */
export function touchLogEntry(
  index: number,
  who: string,
  word: string,
  outcome: TouchOutcome,
  what: string,
): LogAction {
  return {
    key: `g${index}`,
    icon: TOUCH_ICON[outcome],
    variant: TOUCH_VARIANT[outcome],
    spans: [`${who} touched `, { text: word.toUpperCase(), bold: true }, ` — ${what}`],
  };
}

/** The turn's last line ("Stopped guessing"). */
export function endLogEntry(text: string): LogAction {
  return { key: "end", icon: "·", variant: "info", spans: [text] };
}
