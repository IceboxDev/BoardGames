import { CARDS } from "@boardgames/core/games/7-wonders/cards";
import type { CardId, WonderStageEffect } from "@boardgames/core/games/7-wonders/types";
import { isLeaderCardId } from "@boardgames/core/games/7-wonders/types";
import type { ReactNode } from "react";
import { Button, Chip, Drawer } from "../../../components/ui";
import { AGE_NUMERAL, COLOR_LABEL, defOf, effectSentence, STAGE_NUMERAL } from "../card-utils";
import { type BuildPrice, paymentTotal, priceLabel, priceTitle } from "../logic/affordability";
import { anyEffectSentence, boardSide, leaderText } from "../logic/expansion-text";
import { cardLabel, FLEET_LABEL } from "../logic/expansions";
import type { DraftInteraction } from "../logic/useDraftInteraction";
import CardArt from "./CardArt";
import { CostIcons, EffectIcons } from "./CardBits";
import { FleetDot } from "./HandActions";
import SevenIcon from "./SevenIcon";

/**
 * The card sheet — a phone's way to play a card. A tap on a hand tile opens
 * it from the bottom edge: the whole printed card, what it does in words,
 * and what it can do this turn as full-width buttons, each with its price —
 * Build, the next wonder stage (whose cost and reward are spelled out
 * below, since the board above may have scrolled them away), the Edifice
 * join, and Discard. Closing it puts the card back. Opened while you wait
 * on the others, it is for reading only.
 */
export default function CardSheet({
  ix,
  cardId,
  onClose,
}: {
  ix: DraftInteraction;
  cardId: CardId;
  onClose: () => void;
}) {
  const name = cardLabel(cardId);
  const leader = isLeaderCardId(cardId);
  const def = leader ? null : defOf(cardId);
  const opts = ix.options.get(cardId);
  const live = ix.selectable && ix.selected === cardId && opts !== undefined;
  const me = ix.view.players[ix.myIndex];
  const stages = me ? boardSide(me.wonderId, me.side).stages : [];
  const built = me?.expansion?.stageOrder ?? [];
  // Siracusa builds in any order: the next stage is the first not yet built.
  let stageIndex = me?.stagesBuilt ?? 0;
  if (built.length > 0) {
    stageIndex = 0;
    while (built.includes(stageIndex)) stageIndex++;
  }
  const next = stages[stageIndex];
  const leadsTo = def
    ? CARDS.filter((c) => c.chainFrom?.includes(def.name)).map((c) => c.name)
    : [];
  const stagePays = opts && ix.stageFleet ? opts.wonderFleetPay : (opts?.wonder ?? []);
  const wonderMin = stagePays.length > 0 ? Math.min(...stagePays.map(paymentTotal)) : null;
  const canBuild = opts ? opts.play.length > 0 || opts.fleetPlay.length > 0 : false;
  const buildPrice = opts && ix.playFleet && opts.fleetPrice ? opts.fleetPrice : opts?.price;
  const fleetName = opts ? (opts.fleet ?? opts.wonderFleet) : null;
  const fleetOffered = Boolean(
    opts &&
      ((opts.fleet && opts.fleetPlay.length > 0) ||
        (opts.wonderFleet && opts.wonderFleetPay.length > 0)),
  );
  const leaderInfo = leader ? leaderText(name) : null;

  return (
    <Drawer
      side="bottom"
      onClose={onClose}
      eyebrow={def ? `${COLOR_LABEL[def.color]} · Age ${AGE_NUMERAL[def.age]}` : "Leader"}
      title={name}
    >
      <div className="flex gap-3">
        <div className="w-32 shrink-0">
          <CardArt cardId={cardId} variant="showcase" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {live && opts ? (
            <>
              {leader ? (
                <Button
                  variant="tinted"
                  tone="emerald"
                  block
                  disabled={!opts.recruit}
                  onClick={ix.recruit}
                  className="h-11 justify-between"
                >
                  <span>Recruit</span>
                  {opts.recruit ? <Muted>{leaderInfo?.cost}</Muted> : <Muted>can't pay</Muted>}
                </Button>
              ) : (
                <Button
                  variant="tinted"
                  tone="emerald"
                  block
                  disabled={!canBuild}
                  onClick={ix.build}
                  className="h-11 justify-between"
                >
                  <span>Build</span>
                  {canBuild && buildPrice ? <Price price={buildPrice} /> : <Muted>can't</Muted>}
                </Button>
              )}
              <Button
                variant="tinted"
                tone="orange"
                block
                disabled={opts.wonder.length === 0 && opts.wonderFleetPay.length === 0}
                onClick={ix.wonder}
                className="h-11 justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <SevenIcon name="wonder" className="h-4 w-4" />
                  {opts.stages.length > 1
                    ? "A stage…"
                    : next
                      ? `Stage ${STAGE_NUMERAL[stageIndex]}`
                      : "Wonder"}
                </span>
                {wonderMin !== null ? (
                  <Price
                    price={wonderMin === 0 ? { kind: "free" } : { kind: "coins", coins: wonderMin }}
                  />
                ) : (
                  <Muted>{next ? "can't" : "done"}</Muted>
                )}
              </Button>
              {fleetOffered && fleetName && (
                <Chip
                  pressed={ix.withFleet}
                  tone="sky"
                  variant="outlined"
                  size="md"
                  onClick={() => ix.setWithFleet(!ix.withFleet)}
                  className="h-11 justify-center"
                >
                  <FleetDot fleet={fleetName} />
                  {ix.withFleet ? "✓ " : ""}Also advance your {FLEET_LABEL[fleetName]}
                </Chip>
              )}
              {ix.joinOffered && ix.edifice && (
                <Chip
                  pressed={ix.participate}
                  tone="amber"
                  variant="outlined"
                  size="md"
                  disabled={!opts.canParticipate}
                  onClick={() => ix.setParticipate(!ix.participate)}
                  className="h-11 justify-center"
                >
                  <SevenIcon name="pawn" className="h-4 w-4" />
                  {ix.participate ? "✓ " : ""}Join {ix.edifice.card} with the stage
                </Chip>
              )}
              <Button
                variant="secondary"
                block
                disabled={!opts.canDiscard}
                onClick={ix.discard}
                className="h-11 justify-between"
              >
                <span className="flex items-center gap-1.5">
                  <SevenIcon name="discard" className="h-4 w-4" />
                  Discard
                </span>
                <span className="inline-flex items-center gap-0.5 text-amber-200">
                  +3
                  <SevenIcon name="coin" className="h-4 w-4" />
                </span>
              </Button>
              {opts.canSellYellow && (
                <Button
                  variant="secondary"
                  block
                  onClick={ix.sellYellow}
                  className="h-11 justify-between"
                >
                  <span className="flex items-center gap-1.5">
                    <SevenIcon name="discard" className="h-4 w-4" />
                    Sell for a Yellow step
                  </span>
                  <FleetDot fleet="yellow" />
                </Button>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-fg-secondary">
                {ix.chosen === cardId
                  ? ix.takeBack
                    ? "Your pick — revealed when everyone has chosen. You can still change it."
                    : "Your pick — revealed when everyone has chosen."
                  : ix.chosen !== null
                    ? "You've chosen this turn. The rest of the hand passes on."
                    : "Not your pick right now."}
              </p>
              {ix.chosen === cardId && ix.takeBack && (
                <Button
                  variant="tinted"
                  tone="accent"
                  size="sm"
                  onClick={() => {
                    ix.takeBack?.();
                    onClose();
                  }}
                >
                  Change pick
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <ul className="flex flex-col gap-1.5 text-xs text-fg-secondary">
        {leaderInfo && (
          <li>
            Costs {leaderInfo.cost} · {leaderInfo.text}
          </li>
        )}
        {def?.effects.map((e, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a card's effects never reorder
          <li key={i} className="flex items-center gap-2">
            <EffectIcons effect={e} size="sm" />
            <span>{effectSentence(e) ?? anyEffectSentence(e)}</span>
          </li>
        ))}
        {live && opts && def && <li className="text-fg-muted">{priceTitle(opts.price)}</li>}
        {def?.chainFrom && def.chainFrom.length > 0 && (
          <Line icon="chain">Free if you own {def.chainFrom.join(" or ")}</Line>
        )}
        {leadsTo.length > 0 && <Line icon="chain">Later builds {leadsTo.join(", ")} free</Line>}
      </ul>

      {me && (
        <section className="flex flex-col gap-1.5 rounded-card-lg bg-fill px-3 py-2 ring-1 ring-line-soft">
          <span className="text-3xs font-semibold uppercase tracking-label text-fg-muted">
            {next ? `Your next stage · ${STAGE_NUMERAL[stageIndex]}` : "Your wonder"}
          </span>
          {next ? (
            <span className="flex flex-wrap items-center gap-2 text-xs text-fg-secondary">
              <CostIcons cost={next.cost} size="sm" className="flex-wrap" />
              <span aria-hidden className="text-fg-muted">
                →
              </span>
              {next.effects.map((e, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a stage's effects never reorder
                <span key={i} className="flex items-center gap-1">
                  <EffectIcons effect={e as WonderStageEffect} size="sm" />
                  <span>{anyEffectSentence(e)}</span>
                </span>
              ))}
            </span>
          ) : (
            <span className="text-xs text-fg-secondary">Every stage is built.</span>
          )}
        </section>
      )}
    </Drawer>
  );
}

function Line({ icon, children }: { icon: "chain"; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <SevenIcon name={icon} className="h-4 w-4 shrink-0" />
      <span>{children}</span>
    </li>
  );
}

function Muted({ children }: { children: ReactNode }) {
  return <span className="text-xs font-normal opacity-70">{children}</span>;
}

function Price({ price }: { price: BuildPrice }) {
  if (price.kind === "coins") {
    return (
      <span className="inline-flex items-center gap-0.5 tabular-nums text-amber-200">
        {price.coins}
        <SevenIcon name="coin" className="h-4 w-4" />
      </span>
    );
  }
  return <span className="text-sm opacity-90">{priceLabel(price)}</span>;
}
