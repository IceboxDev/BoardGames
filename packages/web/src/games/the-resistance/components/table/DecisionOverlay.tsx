import { describeAction, nameOf, questionOf } from "@boardgames/core/games/the-resistance/ai/asks";
import { PLOT_CARDS } from "@boardgames/core/games/the-resistance/plot-cards";
import type { ChiefCard, MissionCard } from "@boardgames/core/games/the-resistance/record";
import type {
  ResistanceAction,
  ResistancePlayerView,
  Step,
} from "@boardgames/core/games/the-resistance/types";
import { Button } from "../../../../components/ui";
import { BoardOverlay } from "../../../../components/ui/BoardOverlay";
import { cn } from "../../../../lib/cn";
import { type ArtName, artUrl, plotArt } from "../../art";

// Every choice that isn't a plain vote or a ready: the mission card, plot
// cards, tokens, the Sergeant, the Trapper, accusations, the Assassin, the
// Inquisitor, investigations. Over the board, never instead of it — the
// player can always peek at the table before choosing.

/** The picture over a choice that isn't a card play. */
function pictureOf(step: Step): ArtName | null {
  switch (step.kind) {
    case "plot-window":
    case "plot-resolve":
      return plotArt(step.card);
    case "plot-give":
      return "plot-back";
    case "assign":
      return `token-${step.token}`;
    case "sergeant":
      return "token-sergeant";
    case "trapper":
      return "card-back";
    case "investigate":
      return "token-investigator";
    case "inquire":
      return "token-inquisitor";
    case "assassinate":
      return "char-assassin";
    case "early-accuse":
      return "char-hunter-spy";
    case "accuse":
      return `char-hunter-${step.side}`;
    default:
      return null;
  }
}

/** A choice made by picking a card: a mission card, or the Loyalty card a Dummy Agent shows. */
interface CardFace {
  label: string;
  art: ArtName;
  tone: string;
}

const CHIEF: Record<ChiefCard, CardFace> = {
  chief: { label: "Chief", art: "loyalty-chief", tone: "bg-amber-700" },
  "resistance-chief": { label: "Resistance Chief", art: "loyalty-chief", tone: "bg-sky-700" },
  "spy-chief": { label: "Spy Chief", art: "loyalty-chief", tone: "bg-rose-700" },
  "not-a-chief": { label: "Not a Chief", art: "loyalty-not-chief", tone: "bg-surface-700" },
};

const CARD: Record<MissionCard, CardFace> = {
  success: { label: "Success", art: "card-success", tone: "border-sky-300 bg-sky-700" },
  fail: { label: "Fail", art: "card-fail", tone: "border-rose-300 bg-rose-700" },
  "rogue-success": {
    label: "Rogue Success",
    art: "card-rogue-success",
    tone: "border-amber-300 bg-amber-700",
  },
  reverse: { label: "Reverse", art: "card-reverse", tone: "border-violet-300 bg-violet-700" },
  "chief-fail": {
    label: "Chief Fail",
    art: "card-chief-fail",
    tone: "border-rose-200 bg-rose-900",
  },
};

export function DecisionOverlay({
  view,
  legal,
  onAction,
}: {
  view: ResistancePlayerView;
  legal: readonly ResistanceAction[];
  onAction: (a: ResistanceAction) => void;
}) {
  const step = view.step;
  const cards = legal.flatMap((action): { action: ResistanceAction; face: CardFace }[] =>
    action.type === "play"
      ? [{ action, face: CARD[action.card] }]
      : action.type === "show"
        ? [{ action, face: CHIEF[action.card] }]
        : [],
  );
  // The leader deals the drawn plot cards one at a time: the card, then who gets it.
  const dealing = step.kind === "plot-give" ? view.plotDrawn[0] : undefined;
  const choices = dealing
    ? legal.filter((a) => a.type === "give-plot" && a.card === dealing)
    : legal;
  const picture = dealing ? plotArt(dealing) : pictureOf(step);
  return (
    <BoardOverlay
      hideLabel="Peek at the table"
      showLabel="Back to your choice"
      backdropClassName="bg-surface-950/70"
    >
      <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 rounded-card-xl border border-line bg-surface-900/95 p-5 shadow-2xl">
        {picture && artUrl(picture) && (
          <img
            src={artUrl(picture)}
            alt=""
            className={cn(
              picture.startsWith("token-") ? "h-20" : "h-36 rounded-card-md shadow-lg max-sm:h-28",
            )}
          />
        )}
        <p className="text-center text-sm text-fg-primary">
          {dealing ? `Who gets ${PLOT_CARDS[dealing].label}?` : questionOf(view, step)}
        </p>
        {dealing && (
          <p className="text-center text-xs text-fg-secondary">
            {PLOT_CARDS[dealing].effect}
            {view.plotDrawn.length > 1 && ` ${view.plotDrawn.length - 1} more to deal after this.`}
          </p>
        )}
        {cards.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-3">
            {cards.map(({ action, face: c }) => {
              const url = artUrl(c.art);
              return (
                // biome-ignore lint/correctness/noRestrictedElements: a mission card is a game piece, its face is the button
                <button
                  key={c.label}
                  type="button"
                  onClick={() => onAction(action)}
                  className={cn(
                    "flex aspect-card w-28 flex-col items-center justify-end overflow-hidden rounded-card-md p-3 font-display text-sm text-white shadow-lg transition hover:-translate-y-1",
                    !url && c.tone,
                  )}
                  style={
                    url
                      ? { backgroundImage: `url("${url}")`, backgroundSize: "100% 100%" }
                      : undefined
                  }
                >
                  <span className="rounded-ui-md bg-surface-950/70 px-2">{c.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex w-full flex-wrap justify-center gap-2">
            {choices.map((a) => (
              <Button
                key={JSON.stringify(a)}
                size="sm"
                variant={
                  a.type === "pass-plot" ||
                  (a.type === "accuse" && a.target === null) ||
                  (a.type === "switch" && a.target === null)
                    ? "secondary"
                    : "primary"
                }
                onClick={() => onAction(a)}
              >
                {a.type === "give-plot" ? nameOf(view, a.to) : describeAction(view, a)}
              </Button>
            ))}
          </div>
        )}
      </div>
    </BoardOverlay>
  );
}
