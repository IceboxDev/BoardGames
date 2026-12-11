import type { DuetKeyEntry, DuetPlayerView } from "@boardgames/core/games/codenames-duet/types";
import { type CoverTone, type GridCard, latestTouchOrder } from "../../codenames/table";
import { sideInitial } from "./labels";

// The live board's cards from one seat's view, in the table kit's shape.

const KEY_TONE: Record<DuetKeyEntry, CoverTone | null> = {
  agent: "green",
  assassin: "ink",
  bystander: null,
};

const live = (view: DuetPlayerView) =>
  view.phase === "clue" || view.phase === "guessing" || view.phase === "sudden-death";

export interface DuetGridContext {
  showKey: boolean;
  /** The clue-giver's chosen targets. */
  chosen: readonly number[];
  /** Cards the clue-giver may choose as targets. */
  choosable: (card: number) => boolean;
  /** The viewer's opened strip clue: its face-down targets. */
  owed: ReadonlySet<number>;
  /** Each seat's name, for the bystander letters. */
  names: readonly (string | null)[];
}

/**
 * The live board from one seat's view: covers, the viewer's own key side,
 * bystander badges, the clue-giver's targets, an opened clue's leftovers and
 * the latest touches in order — what the classic board shows, Duet's way.
 */
export function duetGridCards(view: DuetPlayerView, ctx: DuetGridContext): GridCard[] {
  const guessable = new Set(view.guessable);
  const recent = live(view) ? latestTouchOrder(view.turns) : null;
  return view.cards.map((card, i) => {
    const deadForBoth = card.bystanderFor.length === 2;
    const touch = recent?.order.get(i);
    return {
      word: card.word,
      cover: card.found ? "green" : deadForBoth ? "tan" : null,
      keyTone: !card.found && ctx.showKey && card.mine ? KEY_TONE[card.mine] : null,
      badges: deadForBoth
        ? []
        : card.bystanderFor.map((s) => ({ label: sideInitial(s, ctx.names), tone: "tan" })),
      pickable: guessable.has(i) || ctx.choosable(i),
      chosen: ctx.chosen.includes(i),
      owed: !card.found && ctx.owed.has(i),
      ...(touch !== undefined ? { touch, touchTone: "green" as const } : {}),
    };
  });
}
