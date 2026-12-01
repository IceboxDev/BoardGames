import type { BotcView } from "@boardgames/core/games/blood-on-the-clocktower/online/view";

// The town feed: the square and the whispers in one stream, in the order they
// happened. A player reads their own whispers in it (marked as private) and,
// for everyone else's, only that one happened ("Ada whispered to Basil"); the
// Storyteller reads every whisper.

export type FeedItem =
  | {
      readonly kind: "say";
      readonly key: string;
      readonly at: number;
      readonly from: number;
      readonly text: string;
    }
  | {
      readonly kind: "whisper";
      readonly key: string;
      readonly at: number;
      readonly from: number;
      readonly to: number;
      readonly text: string;
      /** Whispered to the reader, by the reader, or (the Storyteller reading) between others. */
      readonly side: "to-you" | "from-you" | "between";
    }
  | {
      /** That a whisper happened, between two others — never what was said. */
      readonly kind: "whispered";
      readonly key: string;
      readonly at: number;
      readonly from: number;
      readonly to: number;
    };

/** Order of things at the same instant: what was said, then whispers, then who whispered. */
const RANK: Record<FeedItem["kind"], number> = { say: 0, whisper: 1, whispered: 2 };

export function townFeed(view: BotcView): FeedItem[] {
  const items: FeedItem[] = view.chat.map((m) => ({
    kind: "say",
    key: `c${m.id}`,
    at: m.at,
    from: m.from,
    text: m.text,
  }));
  for (const w of view.whispers) {
    items.push({
      kind: "whisper",
      key: `w${w.id}`,
      at: w.at,
      from: w.from,
      to: w.to,
      text: w.text,
      side: w.to === view.you ? "to-you" : w.from === view.you ? "from-you" : "between",
    });
  }
  if (view.role === "player") {
    view.whisperTicker.forEach((w, i) => {
      items.push({ kind: "whispered", key: `t${i}:${w.at}`, at: w.at, from: w.from, to: w.to });
    });
  }
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => a.item.at - b.item.at || RANK[a.item.kind] - RANK[b.item.kind] || a.i - b.i)
    .map(({ item }) => item);
}

/** Who the reader may write to: the town square ("town"), else a seat to whisper to. */
export type Recipient = "town" | number;

/** The button's words for the floor as the view shows it. */
export function floorLabel(
  floor: { speaker: number; status: "writing" | "ready"; called: boolean },
  names: readonly string[],
): { label: string; disabled: boolean } {
  const name = names[floor.speaker] ?? `Player ${floor.speaker}`;
  if (floor.called) return { label: `${name} is typing…`, disabled: true };
  return floor.status === "ready"
    ? { label: `Hear ${name}`, disabled: false }
    : { label: `${name} is typing…`, disabled: false };
}
