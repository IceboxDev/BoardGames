import type { CardId } from "@boardgames/core/games/7-wonders/types";
import { getWonderDef } from "@boardgames/core/games/7-wonders/wonders";
import { type ReactNode, useMemo } from "react";
import { MicroLabel } from "../../../../components/ui";
import { useMediaQuery, WIDE_BOARD_QUERY } from "../../../../hooks/useMediaQuery";
import { cn } from "../../../../lib/cn";
import { expansionFlagsOf } from "../../logic/expansions";
import { neighbourOf, seatStatus, stageAges } from "../../logic/table";
import type { DraftInteraction } from "../../logic/useDraftInteraction";
import { StatusDot } from "../CityNavigator";
import CitySummary from "../city/CitySummary";
import Tableau from "../city/Tableau";
import TableauTiles from "../city/TableauTiles";
import WonderBoard from "../city/WonderBoard";
import CityShelf from "../expansions/CityShelf";
import Shipyard, { FleetTracks } from "../expansions/Shipyard";
import SevenIcon, { CoinToken } from "../SevenIcon";

/**
 * A city, large: who it is and where it stands, its wonder board, and its
 * cards in colour columns beside its numbers. Every seat has one (it is all
 * public); only yours answers the card in your hand — the next wonder stage
 * glows if it can take it, and the card shows where it would go.
 *
 * A phone stacks it in the order a decision needs it: the board at phone
 * scale (name, the four numbers on one line, every stage with its cost and
 * reward), then the built cards as tiles, then the city's panels.
 */
export default function CityView({
  ix,
  seat,
  names,
}: {
  ix: DraftInteraction;
  seat: number;
  names: readonly string[];
}) {
  const { view, myIndex } = ix;
  const wide = useMediaQuery(WIDE_BOARD_QUERY);
  const p = view.players[seat];
  const mine = seat === myIndex;
  const side = neighbourOf(myIndex, seat, view.playerCount);
  const status = seatStatus(view, seat);

  const fresh = useMemo(
    () =>
      new Set<CardId>(
        view.lastRevealed
          .filter((r) => r.playerIndex === seat && r.action === "play-card")
          .map((r) => r.cardId),
      ),
    [view.lastRevealed, seat],
  );

  if (!p) return <p className="text-sm text-fg-muted">Nobody sits there.</p>;

  const stages = getWonderDef(p.wonderId).sides[p.side].stages.length;
  const flags = expansionFlagsOf(view);
  const anyExpansion = flags.leaders || flags.cities || flags.armada;
  const x = p.expansion;
  const sel = mine ? ix.current : null;
  const stageLive = Boolean(sel && sel.wonder.length > 0 && ix.selectable);
  const ghost =
    mine && ix.selected && ix.current && ix.current.play.length > 0 ? ix.selected : null;
  const victories = p.militaryTokens.filter((t) => t > 0).reduce((a, b) => a + b, 0);
  const defeats = p.militaryTokens.filter((t) => t < 0).length;

  // Yours needs no label; another city says whose it is and where it sits.
  const owner = (
    <span className="flex min-w-0 items-center gap-1.5">
      {!mine && <span className="truncate font-semibold text-fg-strong">{names[seat]}</span>}
      <StatusDot status={status} />
      {side && (
        <span className="shrink-0 text-4xs font-semibold uppercase tracking-label text-fg-strong/60">
          {side === "left" ? "◂ your left" : "your right ▸"}
        </span>
      )}
      {!mine && <span className="shrink-0 text-fg-strong/50">· {p.handCount} in hand</span>}
    </span>
  );

  const conflicts = victories - defeats;
  const conflictText = conflicts > 0 ? `+${conflicts}` : conflicts < 0 ? `−${-conflicts}` : "0";
  // Four matched cells: icon and number at one size, centred over a label.
  const stats = (
    <div className="grid shrink-0 grid-cols-4 rounded-card-lg bg-surface-950/80 py-1.5 shadow-lg ring-1 ring-black/50 backdrop-blur-md">
      <Stat
        label="VP now"
        value={p.score.total}
        icon={<SevenIcon name="laurel" className="h-5 w-5" />}
      />
      <Stat label="Coins" value={p.coins} icon={<CoinToken className="h-5 w-5" />} />
      <Stat
        label="Shields"
        value={p.shields}
        icon={<SevenIcon name="shield" className="h-5 w-5" />}
      />
      <Stat
        label="Conflicts"
        value={conflictText}
        icon={<SevenIcon name={conflicts < 0 ? "defeat" : "victory"} className="h-5 w-5" />}
        title={`Military tokens: ${victories} VP won, ${defeats} defeat${defeats === 1 ? "" : "s"}`}
        tone={conflicts > 0 ? "text-emerald-300" : conflicts < 0 ? "text-rose-300" : undefined}
      />
    </div>
  );

  // Phones: the same four numbers on one dark pill, labelled for readers.
  const statLine = (
    <div className="flex shrink-0 items-center gap-3 rounded-full bg-surface-950/80 px-2.5 py-0.5 text-sm font-bold tabular-nums text-fg-strong shadow-lg ring-1 ring-black/50">
      <span role="img" className="flex items-center gap-1" aria-label={`${p.score.total} VP now`}>
        <SevenIcon name="laurel" className="h-4 w-4" />
        {p.score.total}
      </span>
      <span role="img" className="flex items-center gap-1" aria-label={`${p.coins} coins`}>
        <CoinToken className="h-4 w-4" />
        {p.coins}
      </span>
      <span role="img" className="flex items-center gap-1" aria-label={`${p.shields} shields`}>
        <SevenIcon name="shield" className="h-4 w-4" />
        {p.shields}
      </span>
      <span
        role="img"
        className={cn(
          "flex items-center gap-1",
          conflicts > 0 ? "text-emerald-300" : conflicts < 0 ? "text-rose-300" : undefined,
        )}
        aria-label={`Military tokens: ${victories} VP won, ${defeats} defeat${defeats === 1 ? "" : "s"}`}
      >
        <SevenIcon name={conflicts < 0 ? "defeat" : "victory"} className="h-4 w-4" />
        {conflictText}
      </span>
    </div>
  );
  const blockedReason =
    mine && ix.selected && !stageLive
      ? p.stagesBuilt >= stages
        ? "Every stage is built"
        : "This card can't pay for the next stage"
      : undefined;

  if (!wide) {
    return (
      <div className="flex shrink-0 flex-col gap-2">
        <WonderBoard
          player={p}
          compact
          owner={owner}
          stats={statLine}
          buildable={stageLive}
          blockedReason={blockedReason}
          onBuild={mine ? ix.wonder : undefined}
          pawns={view.playerEdifice?.[seat]?.participation}
          stageAges={stageAges(view.actionLog, seat)}
        />
        {x?.fleets && (
          <div className="rounded-card-xl bg-surface-950/45 px-2.5 py-2 shadow-inner ring-1 ring-black/50">
            <FleetTracks fleets={x.fleets} />
          </div>
        )}
        {anyExpansion && <CityShelf player={p} flags={flags} mine={mine} compact />}
        <div className="rounded-card-xl bg-surface-950/45 px-2.5 py-2 shadow-inner ring-1 ring-black/50">
          <TableauTiles key={seat} tableau={p.tableau} fresh={fresh} ghost={ghost} />
        </div>
        <CitySummary view={view} seat={seat} names={names} />
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col gap-2 lg:min-h-0 lg:flex-1 lg:shrink">
      <div className="flex h-[19rem] shrink-0 flex-row gap-2">
        <WonderBoard
          player={p}
          className="h-full min-w-0 flex-1"
          owner={owner}
          stats={stats}
          buildable={stageLive}
          blockedReason={blockedReason}
          onBuild={mine ? ix.wonder : undefined}
          pawns={view.playerEdifice?.[seat]?.participation}
          stageAges={stageAges(view.actionLog, seat)}
        />
        {/* Armada: the Shipyard stands beside the wonder, as at the table. */}
        {x?.fleets && x.shipyard !== undefined && (
          <Shipyard shipyard={x.shipyard} fleets={x.fleets} className="h-full" />
        )}
        <CitySummary view={view} seat={seat} names={names} className="h-full w-[30rem] shrink-0" />
      </div>
      {anyExpansion && (
        <CityShelf player={p} flags={flags} mine={mine} className="h-[8.5rem] shrink-0" />
      )}

      <div className="flex min-h-0 flex-1 flex-col rounded-card-xl bg-surface-950/45 px-3 py-2 shadow-inner ring-1 ring-black/50">
        <Tableau
          key={seat}
          black={flags.cities}
          tableau={p.tableau}
          fresh={fresh}
          ghost={ghost}
          className="min-h-0 flex-1"
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  title,
  tone,
}: {
  label: string;
  value: number | string;
  icon: ReactNode;
  title?: string;
  tone?: string;
}) {
  return (
    <div className="flex w-[4.25rem] flex-col items-center gap-0.5" title={title}>
      <span
        className={cn(
          "flex h-6 items-center justify-center gap-1 text-lg font-bold leading-none tabular-nums",
          tone ?? "text-fg-strong",
        )}
      >
        {icon}
        {value}
      </span>
      <MicroLabel>{label}</MicroLabel>
    </div>
  );
}
