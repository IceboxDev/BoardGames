import type { ActionLogAction, ActionLogEntry, Card } from "@boardgames/core/games/durak/types";
import { RANK_LABELS, SUIT_COLORS, SUIT_SYMBOLS } from "@boardgames/core/games/durak/types";
import type {
  LogAction,
  LogBlock,
  LogCardRef,
  LogSpan,
  LogTextSpan,
  LogVariant,
} from "../../components/action-log";
import { cardSvg } from "./logic/cards";

const VARIANT_MAP: Record<ActionLogAction, LogVariant> = {
  attack: "action",
  defend: "success",
  "throw-in": "action",
  transfer: "action",
  take: "danger",
  pass: "neutral",
  "bout-won": "success",
  "bout-lost": "danger",
  out: "success",
};

const ICON_MAP: Record<ActionLogAction, string> = {
  attack: "⚔️",
  defend: "🛡️",
  "throw-in": "➕",
  transfer: "↪️",
  take: "📥",
  pass: "⏭️",
  "bout-won": "✅",
  "bout-lost": "❌",
  out: "🏁",
};

const ME = "#7dd3fc";
const OTHER = "#fdba74";

function who(labels: readonly string[], seat: number | undefined): LogTextSpan {
  const text = seat === undefined ? "Someone" : (labels[seat] ?? `Seat ${seat + 1}`);
  return { text, bold: true, color: text === "You" ? ME : OTHER };
}

function cardRef(card: Card): LogCardRef {
  return {
    card: `${RANK_LABELS[card.rank]}${SUIT_SYMBOLS[card.suit]}`,
    color: SUIT_COLORS[card.suit] === "red" ? "#ef4444" : "#9ca3af",
    imageUrl: cardSvg(card.rank, card.suit) || undefined,
  };
}

function cardSpans(entry: ActionLogEntry): LogSpan[] {
  const cards = entry.cards ?? (entry.card ? [entry.card] : []);
  return cards.flatMap((card, i) => (i === 0 ? [cardRef(card)] : [" ", cardRef(card)]));
}

function spans(entry: ActionLogEntry, labels: readonly string[]): LogSpan[] {
  const actor = who(labels, entry.playerIndex);
  const verb = (you: string, other: string) => (actor.text === "You" ? you : other);
  switch (entry.action) {
    case "attack":
      return [actor, verb(" lead ", " leads "), ...cardSpans(entry)];
    case "defend":
      return [
        actor,
        verb(" beat ", " beats "),
        ...(entry.attackCard ? [cardRef(entry.attackCard)] : []),
        " with ",
        ...(entry.card ? [cardRef(entry.card)] : []),
      ];
    case "throw-in":
      return [actor, verb(" throw in ", " throws in "), ...cardSpans(entry)];
    case "transfer":
      return [
        actor,
        verb(" pass it on with ", " passes it on with "),
        ...cardSpans(entry),
        " to ",
        who(labels, entry.to),
      ];
    case "take":
      return [actor, verb(" take", " takes")];
    case "pass":
      return [actor, verb(" are done", " is done")];
    case "bout-won":
      return [actor, verb(" beat it all off", " beats it all off")];
    case "bout-lost":
      return [actor, verb(" pick it all up", " picks it all up")];
    case "out":
      return [actor, verb(" are out!", " is out!")];
  }
}

/** The game's log, one block per bout, named from the viewer's side. */
export function mapDurakLog(
  entries: readonly ActionLogEntry[],
  labels: readonly string[],
): LogBlock[] {
  const blocks: LogBlock[] = [];
  let current: LogBlock | null = null;
  // bout-won / bout-lost / out are logged after the bout counter moves on —
  // they belong to the bout that just ended.
  const boutOf = (e: ActionLogEntry) =>
    e.action === "bout-won" || e.action === "bout-lost" || e.action === "out"
      ? Math.max(0, e.turn - 1)
      : e.turn;
  entries.forEach((entry, i) => {
    const bout = boutOf(entry);
    if (!current || current.key !== bout) {
      current = { key: bout, label: `Bout ${bout + 1}`, actions: [] };
      blocks.push(current);
    }
    const action: LogAction = {
      key: `${bout}-${i}`,
      icon: ICON_MAP[entry.action],
      spans: spans(entry, labels),
      variant: VARIANT_MAP[entry.action],
    };
    current.actions.push(action);
  });
  return blocks;
}
