import {
  applyConnect4Event,
  type BgaConnect4Fold,
  type BgaConnect4View,
  initConnect4Fold,
  toConnect4Record,
  ungradedMoves,
} from "@boardgames/core/games/connect-4/bga/adapter";
import { useMemo, useRef, useState } from "react";
import {
  BgaBridgeHeader,
  BgaBridgeScreen,
  type BgaLiveProps,
} from "../../../components/bga/BgaBridgeScreen";
import { useBgaStream } from "../../../components/bga/useBgaStream";
import { SegmentedControl } from "../../../components/ui";
import { AnalysisBoard } from "../components/analysis/AnalysisBoard";
import { colourInk } from "../components/board/palette";
import { colourName, endWords, openingName } from "../logic/text";
import PlayOnBga from "./PlayOnBga";

type Mode = "play" | "bridge";
const MODE_KEY = "c4-bga-mode";

/**
 * Connect 4 on BGA: play a BGA game from our board (our server queues and
 * moves for you), or mirror a table you play in a BGA tab (the userscript
 * bridge) onto the live analysis board.
 */
export default function BgaScreen() {
  const [mode, setModeState] = useState<Mode>(() =>
    localStorage.getItem(MODE_KEY) === "bridge" ? "bridge" : "play",
  );
  const setMode = (next: Mode) => {
    localStorage.setItem(MODE_KEY, next);
    setModeState(next);
  };
  return (
    <div className="flex min-h-0 w-full flex-1 flex-col">
      <div className="flex shrink-0 justify-center px-4 pt-3">
        <SegmentedControl
          size="sm"
          options={[
            { value: "play", label: "Play on BGA" },
            { value: "bridge", label: "Mirror a BGA tab" },
          ]}
          value={mode}
          onChange={setMode}
        />
      </div>
      {mode === "play" ? (
        <PlayOnBga onBridge={() => setMode("bridge")} />
      ) : (
        <BgaBridgeScreen game="connect-4" gameName="Connect Four" Live={BgaLive} />
      )}
    </div>
  );
}

/** A shallow copy, so React sees each folded event (the fold mutates in place). */
function snapshot(view: BgaConnect4View | null): BgaConnect4View | null {
  return view ? { ...view, moves: [...view.moves], seatColour: [...view.seatColour] } : null;
}

/**
 * The BGA table, live, on the analysis board: it follows each new disc unless
 * you've stepped back, and the solver's chips, grades and side lines are on
 * throughout (it's a mirror, not a game you're playing here). At the end the
 * server has saved it to Match History.
 */
export function BgaLive({ session, ingestToken, onLeave }: BgaLiveProps) {
  const fold = useRef<BgaConnect4Fold>(initConnect4Fold());
  const [view, setView] = useState<BgaConnect4View | null>(null);
  const connected = useBgaStream(
    session.id,
    (event) => {
      applyConnect4Event(fold.current, event);
      setView(snapshot(fold.current.view));
    },
    () => {
      fold.current = initConnect4Fold();
      setView(null);
    },
  );
  const game = useMemo(() => (view ? toConnect4Record(view) : null), [view]);
  const names = useMemo(() => view?.players.map((p) => p.name) ?? [], [view]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-col gap-2 px-4 pt-3 lg:px-10">
        <BgaBridgeHeader
          session={session}
          ingestToken={ingestToken}
          onLeave={onLeave}
          connected={connected}
          gameName="Connect Four"
        />
        {view && <TableLine view={view} names={names} />}
      </div>
      {view && game ? (
        <AnalysisBoard
          // A new table (a new checkpoint) starts the board over.
          key={`${view.tableId}:${view.cols}x${view.rows}`}
          game={game}
          cols={view.cols}
          rows={view.rows}
          popOut={false}
          names={names}
          practiceSeats={[0, 1]}
          ungraded={ungradedMoves(view)}
          live={!view.finished}
        />
      ) : (
        <div className="m-4 flex h-48 items-center justify-center rounded-card-lg border border-line bg-surface-900/60">
          <p className="text-sm italic text-fg-disabled">
            Waiting for the first game snapshot from BGA…
          </p>
        </div>
      )}
    </div>
  );
}

/** Who plays which colour, the rule and where the game stands — plus anything that didn't read. */
function TableLine({ view, names }: { view: BgaConnect4View; names: readonly string[] }) {
  const players = view.players.map((p, seat) => (
    <span key={p.id} style={{ color: colourInk(view.seatColour[seat]) }} className="font-semibold">
      {p.name} ({colourName(view.seatColour[seat])})
    </span>
  ));
  const status = view.finished
    ? `${endWords(toConnect4Record(view), names).brief} · saved to Match History`
    : `${colourName(view.toMove)} to move`;
  return (
    <div className="flex flex-col gap-1 text-sm text-fg-secondary">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {players[0]} <span className="text-fg-muted">vs</span> {players[1]}
        <span className="text-fg-muted">
          · {view.cols}×{view.rows} · {openingName(view.opening)} · {status}
        </span>
      </p>
      {view.reconstructed > 0 && (
        <p className="text-xs text-fg-muted">
          Joined mid-game: the first {view.reconstructed} discs are shown in a possible order, not
          the real one, and aren't graded.
        </p>
      )}
      {(view.problems.length > 0 || view.unknownTypes.length > 0) && (
        <p className="text-xs text-amber-300">
          {[...view.problems, ...view.unknownTypes.map((t) => `Unread BGA event: ${t}`)].join(
            " · ",
          )}
        </p>
      )}
    </div>
  );
}
