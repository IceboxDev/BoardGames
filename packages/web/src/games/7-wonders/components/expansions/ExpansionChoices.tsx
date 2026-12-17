import type { SevenWondersPlayerView } from "@boardgames/core/games/7-wonders/machine";
import type { Fleet, SevenWondersAction } from "@boardgames/core/games/7-wonders/types";
import { Button } from "../../../../components/ui";
import { STAGE_NUMERAL } from "../../card-utils";
import { paymentTotal, wonderPayments } from "../../logic/affordability";
import { islandArt, leaderArt } from "../../logic/expansion-art";
import { anyEffectSentence, boardSide, islandText, leaderText } from "../../logic/expansion-text";
import { FLEET_LABEL, FLEET_ROLE } from "../../logic/expansions";
import type { DraftInteraction } from "../../logic/useDraftInteraction";
import ChoiceOverlay from "../ChoiceOverlay";
import { FleetDot } from "../HandActions";
import SevenIcon from "../SevenIcon";
import SpriteCard from "./SpriteCard";

type Of<T extends SevenWondersAction["type"]> = Extract<SevenWondersAction, { type: T }>;

const only = <T extends SevenWondersAction["type"]>(
  actions: readonly SevenWondersAction[],
  type: T,
): Of<T>[] => actions.filter((a): a is Of<T> => a.type === type);

/**
 * The Leaders / Cities / Armada decisions that are not a card from the hand,
 * each a peekable panel over the board (`ChoiceOverlay`): the Leaders draft,
 * the Cities Coin-loss choice, the free Fleet steps, the Island to keep,
 * Telesilla's token, Abu Simbel's Leader, Roma's extra recruit, and
 * Siracusa's stage. Nothing here in a base game.
 */
export default function ExpansionChoices({
  ix,
  legalActions,
  onAction,
  still,
}: {
  ix: DraftInteraction;
  legalActions: readonly SevenWondersAction[];
  onAction: (action: SevenWondersAction) => void;
  /** Game over or looking back: nothing to answer. */
  still: boolean;
}) {
  const { view, myIndex } = ix;
  if (still || !view.expansion) return null;

  if (ix.stagePick) return <StagePicker ix={ix} />;

  const step = view.phase === "selecting" ? view.expansion.step : undefined;
  if (step === "draft" && view.me)
    return <DraftPanel view={view} legal={legalActions} onAction={onAction} />;
  if (step === "coin-loss" && view.me) {
    const pays = only(legalActions, "pay-loss");
    if (pays.length > 0) return <CoinLossPanel view={view} pays={pays} onAction={onAction} />;
    return null;
  }

  const pending = view.phase === "pending" ? view.pending : null;
  if (!pending || pending.playerIndex !== myIndex) return null;
  const skip = legalActions.some((a) => a.type === "skip-pending");
  switch (pending.kind) {
    case "advance-fleet":
    case "advance-fleets":
      return (
        <FleetPanel
          single={only(legalActions, "choose-fleet")}
          multi={only(legalActions, "choose-fleets")}
          count={pending.count ?? 1}
          skip={skip}
          onAction={onAction}
        />
      );
    case "island":
      return (
        <IslandPanel
          picks={only(legalActions, "pick-island")}
          level={pending.level ?? 1}
          skip={skip}
          onAction={onAction}
        />
      );
    case "telesilla":
      return (
        <TelesillaPanel
          gives={only(legalActions, "give-victory")}
          skip={skip}
          onAction={onAction}
        />
      );
    case "entomb":
      return <EntombPanel picks={only(legalActions, "entomb")} skip={skip} onAction={onAction} />;
    case "recruit-extra":
      return <RecruitExtraPanel picks={only(legalActions, "recruit")} onAction={onAction} />;
    default:
      return null;
  }
}

function skipButton(onAction: (a: SevenWondersAction) => void, label: string) {
  return (
    <Button variant="secondary" onClick={() => onAction({ type: "skip-pending" })}>
      {label}
    </Button>
  );
}

/** A row of printed Leaders, each a button (or just shown). */
function LeaderRow({
  names,
  onPick,
  dim = false,
  verb,
}: {
  names: readonly string[];
  onPick?: (name: string) => void;
  dim?: boolean;
  verb: string;
}) {
  return (
    <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
      {names.map((name, k) => {
        const info = leaderText(name);
        const card = (
          <SpriteCard
            key={name}
            art={leaderArt(name)}
            label={name}
            title={`${name} — costs ${info.cost}: ${info.text}`}
            dim={dim}
          />
        );
        return onPick ? (
          <Button
            // biome-ignore lint/suspicious/noArrayIndexKey: positional, as a hand is dealt
            key={`${name}-${k}`}
            variant="plain"
            bleed
            onClick={() => onPick(name)}
            aria-label={`${verb} ${name}`}
            className="h-auto transition-transform hover:-translate-y-1"
          >
            {card}
          </Button>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: positional
          <div key={`${name}-${k}`}>{card}</div>
        );
      })}
    </div>
  );
}

/** Leaders draft: keep one of the hand, pass the rest — four times. */
function DraftPanel({
  view,
  legal,
  onAction,
}: {
  view: SevenWondersPlayerView;
  legal: readonly SevenWondersAction[];
  onAction: (a: SevenWondersAction) => void;
}) {
  const draft = view.me?.expansion?.leaderDraft ?? [];
  const kept = view.me?.expansion?.leaderHand ?? [];
  const picks = only(legal, "draft-leader");
  const waiting = picks.length === 0;
  return (
    <ChoiceOverlay
      eyebrow={`Leaders draft · ${kept.length + (waiting ? 0 : 1)} of 4`}
      title={waiting ? "Passed — waiting for the others" : "Keep one Leader"}
      subtitle={
        waiting
          ? "The rest of your hand went to your neighbour. Your next hand comes when everyone has picked."
          : "Keep one and pass the rest to your neighbour. Recruit them later, at the start of each Age, for their cost in coins."
      }
      returnLabel="Back to the draft"
      className="max-w-5xl"
    >
      <div className="flex flex-col gap-4">
        {draft.length > 0 && (
          <LeaderRow
            names={draft}
            dim={waiting}
            verb="Keep"
            onPick={waiting ? undefined : (leader) => onAction({ type: "draft-leader", leader })}
          />
        )}
        {kept.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-3xs font-semibold uppercase tracking-label text-fg-muted">
              Kept so far
            </h3>
            <div className="w-full max-w-xl">
              <LeaderRow names={kept} verb="Kept" />
            </div>
          </section>
        )}
      </div>
    </ChoiceOverlay>
  );
}

/** Cities: this turn's Coin losses — pay them, or take Debt (−1 VP each) for what you don't. */
function CoinLossPanel({
  view,
  pays,
  onAction,
}: {
  view: SevenWondersPlayerView;
  pays: Of<"pay-loss">[];
  onAction: (a: SevenWondersAction) => void;
}) {
  const loss = view.me?.expansion?.coinLoss ?? 0;
  const coins = view.players[view.me?.index ?? 0]?.coins ?? 0;
  const options = [...pays].sort((a, b) => b.coins - a.coins);
  return (
    <ChoiceOverlay
      eyebrow="Cities · Coin loss"
      title={`You lose ${loss} coin${loss === 1 ? "" : "s"}`}
      subtitle={`Pay from your ${coins} coin${coins === 1 ? "" : "s"}, or take a Debt token (−1 VP at the end) for each coin you don't pay.`}
      returnLabel="Back to the coin loss"
      className="max-w-md"
    >
      <div className="flex flex-col gap-2">
        {options.map((a, k) => {
          const debt = loss - a.coins;
          return (
            <Button
              key={a.coins}
              variant={k === 0 ? "tinted" : "secondary"}
              tone={k === 0 ? "amber" : undefined}
              block
              autoFocus={k === 0}
              onClick={() => onAction(a)}
              className="h-auto justify-between py-2"
            >
              <span className="flex items-center gap-1.5">
                Pay {a.coins}
                <SevenIcon name="coin" className="h-4 w-4" />
              </span>
              <span className={debt > 0 ? "text-rose-300" : "opacity-70"}>
                {debt > 0 ? `${debt} Debt · −${debt} VP` : "no Debt"}
              </span>
            </Button>
          );
        })}
      </div>
    </ChoiceOverlay>
  );
}

/** Armada: a free step for one Fleet of your choice, or several different ones. */
function FleetPanel({
  single,
  multi,
  count,
  skip,
  onAction,
}: {
  single: Of<"choose-fleet">[];
  multi: Of<"choose-fleets">[];
  count: number;
  skip: boolean;
  onAction: (a: SevenWondersAction) => void;
}) {
  const many = multi.length > 0;
  const words = (fleets: readonly Fleet[]) => fleets.map((f) => FLEET_LABEL[f]).join(" + ");
  return (
    <ChoiceOverlay
      eyebrow="Armada · Free Fleet steps"
      title={many ? `Advance ${count} different Fleets` : "Advance a Fleet of your choice"}
      subtitle="One space each, free. A Fleet's new space pays out as usual."
      returnLabel="Back to the Fleets"
      className="max-w-lg"
      footer={skip && single.length === 0 && !many ? skipButton(onAction, "Continue") : undefined}
    >
      <div className="flex flex-col gap-2">
        {single.map((a) => (
          <Button
            key={a.fleet}
            variant="secondary"
            block
            onClick={() => onAction(a)}
            className="h-auto justify-between py-2"
          >
            <span className="flex items-center gap-2">
              <FleetDot fleet={a.fleet} className="h-3.5 w-3.5" />
              {FLEET_LABEL[a.fleet]}
            </span>
            <span className="text-xs opacity-70">{FLEET_ROLE[a.fleet]}</span>
          </Button>
        ))}
        {multi.map((a) => (
          <Button
            key={a.fleets.join("+")}
            variant="secondary"
            block
            onClick={() => onAction(a)}
            className="h-auto justify-start gap-2 py-2"
          >
            {a.fleets.map((f) => (
              <FleetDot key={f} fleet={f} className="h-3.5 w-3.5" />
            ))}
            {words(a.fleets)}
          </Button>
        ))}
        {single.length === 0 && !many && (
          <p className="text-sm text-fg-secondary">Every Fleet is home: nothing to move.</p>
        )}
      </div>
    </ChoiceOverlay>
  );
}

/** Armada: keep one of the Islands explored. */
function IslandPanel({
  picks,
  level,
  skip,
  onAction,
}: {
  picks: Of<"pick-island">[];
  level: 1 | 2 | 3;
  skip: boolean;
  onAction: (a: SevenWondersAction) => void;
}) {
  return (
    <ChoiceOverlay
      eyebrow={`Armada · Exploration · Level ${STAGE_NUMERAL[level - 1]}`}
      title={picks.length > 1 ? "Keep one Island" : "An Island found"}
      subtitle="It goes face up into your city; the others go back under their deck."
      returnLabel="Back to the Islands"
      className="max-w-3xl"
      footer={skip && picks.length === 0 ? skipButton(onAction, "Continue") : undefined}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {picks.map((a) => (
          <Button
            key={a.island}
            variant="plain"
            bleed
            onClick={() => onAction(a)}
            aria-label={`Keep ${a.island}: ${islandText(a.island)}`}
            className="h-auto flex-col items-stretch gap-1 transition-transform hover:-translate-y-1"
          >
            <SpriteCard art={islandArt(a.island)} label={a.island} title={islandText(a.island)} />
          </Button>
        ))}
      </div>
    </ChoiceOverlay>
  );
}

/** Leaders (Telesilla, someone else's): give up one Military Victory token. */
function TelesillaPanel({
  gives,
  skip,
  onAction,
}: {
  gives: Of<"give-victory">[];
  skip: boolean;
  onAction: (a: SevenWondersAction) => void;
}) {
  return (
    <ChoiceOverlay
      eyebrow="Telesilla"
      title="Give up a Victory token"
      subtitle="A rival's Telesilla takes one of your Military Victory tokens — you choose which."
      returnLabel="Back to the tokens"
      className="max-w-md"
      footer={skip && gives.length === 0 ? skipButton(onAction, "Continue") : undefined}
    >
      <div className="flex flex-wrap gap-2">
        {[...gives]
          .sort((a, b) => a.value - b.value)
          .map((a) => (
            <Button key={a.value} variant="secondary" onClick={() => onAction(a)}>
              <SevenIcon name="victory" className="h-4 w-4" />
              Worth {a.value}
            </Button>
          ))}
      </div>
    </ChoiceOverlay>
  );
}

/** Abu Simbel: lay one recruited Leader face down — twice its cost in VP at the end. */
function EntombPanel({
  picks,
  skip,
  onAction,
}: {
  picks: Of<"entomb">[];
  skip: boolean;
  onAction: (a: SevenWondersAction) => void;
}) {
  return (
    <ChoiceOverlay
      eyebrow="Abu Simbel"
      title="Entomb a Leader"
      subtitle="Lay one of your recruited Leaders face down: its power is gone, and it scores twice its cost at the end."
      returnLabel="Back to your Leaders"
      className="max-w-4xl"
      footer={skip && picks.length === 0 ? skipButton(onAction, "Continue") : undefined}
    >
      <LeaderRow
        names={picks.map((a) => a.leader)}
        verb="Entomb"
        onPick={(leader) => onAction({ type: "entomb", leader })}
      />
    </ChoiceOverlay>
  );
}

/** Roma (Night): recruit one more Leader at once, paying its cost — or none. */
function RecruitExtraPanel({
  picks,
  onAction,
}: {
  picks: Of<"recruit">[];
  onAction: (a: SevenWondersAction) => void;
}) {
  return (
    <ChoiceOverlay
      eyebrow="Roma"
      title="Recruit one more Leader"
      subtitle="At once, paying its cost."
      returnLabel="Back to your Leaders"
      className="max-w-4xl"
      footer={skipButton(onAction, "No one more")}
    >
      {picks.length === 0 ? (
        <p className="text-sm text-fg-secondary">No Leader in your hand you can pay for.</p>
      ) : (
        <LeaderRow
          names={picks.map((a) => a.leader)}
          verb="Recruit"
          onPick={(leader) => onAction({ type: "recruit", leader })}
        />
      )}
    </ChoiceOverlay>
  );
}

/** Siracusa: which stage the card goes under (they are built in any order). */
function StagePicker({ ix }: { ix: DraftInteraction }) {
  const pick = ix.stagePick;
  const me = ix.view.players[ix.myIndex];
  const opts = pick ? ix.options.get(pick.cardId) : undefined;
  if (!pick || !me || !opts) return null;
  const stages = boardSide(me.wonderId, me.side).stages;
  return (
    <ChoiceOverlay
      eyebrow="Siracusa"
      title="Build which stage?"
      subtitle="Siracusa's stages may be built in any order."
      returnLabel="Back to the stages"
      className="max-w-lg"
      footer={
        <Button variant="link" size="sm" onClick={ix.closeStagePick}>
          Cancel
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        {pick.stages.map((i) => {
          const pays = wonderPayments(opts, {
            fleet: Boolean(ix.stageFleet),
            stage: i,
          });
          const min = pays.length > 0 ? Math.min(...pays.map(paymentTotal)) : null;
          return (
            <Button
              key={i}
              variant="secondary"
              block
              disabled={min === null}
              onClick={() => ix.wonderAt(pick.cardId, i)}
              className="h-auto justify-between py-2"
            >
              <span className="flex min-w-0 items-center gap-2">
                <SevenIcon name="wonder" className="h-4 w-4 shrink-0" />
                Stage {STAGE_NUMERAL[i]}
                <span className="truncate text-xs opacity-70">
                  {stages[i]?.effects.map(anyEffectSentence).join(" · ")}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5 tabular-nums text-amber-200">
                {min === null ? "—" : min === 0 ? "Free" : min}
                {min !== null && min > 0 && <SevenIcon name="coin" className="h-4 w-4" />}
              </span>
            </Button>
          );
        })}
      </div>
    </ChoiceOverlay>
  );
}
