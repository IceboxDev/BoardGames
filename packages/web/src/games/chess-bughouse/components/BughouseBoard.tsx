import type { Color } from "@boardgames/core/games/chess/engine/types";
import type {
  BughouseAction,
  BughousePlayerView,
} from "@boardgames/core/games/chess-bughouse/schemas";
import { useEffect, useMemo, useState } from "react";
import { type GameMenuItem, GameScreen } from "../../../components/game-layout";
import { Button, Eyebrow, Spinner, Surface, useConfirm } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import ChessBoard from "../../chess/components/board/ChessBoard";
import { ClockDisplay } from "../../chess/components/ClockDisplay";
import { PlayerStrip } from "../../chess/components/PlayerStrip";
import { useBox } from "../../chess/logic/board-view";
import { pocketsOf } from "../../chess/logic/moves";
import { playSound, readMuted, soundForSan } from "../../chess/logic/sound";
import { PocketTray } from "./PocketTray";
import { SIGNAL_TEXT } from "./signals";

/** Seat on `board` playing `color` (0 = A-White … 3 = B-Black). */
const seatAt = (board: 0 | 1, color: Color) => board * 2 + (color === "w" ? 0 : 1);
const other = (c: Color): Color => (c === "w" ? "b" : "w");
const BOARD_NAME = ["Board A", "Board B"] as const;

/** Two strips + two pockets around each board. */
const CHROME_H = 2 * (48 + 32) + 24;
const SIDE_BY_SIDE_MIN_W = 720;
/** Phone, big board: a strip above and below, its pocket on the same row. */
const BIG_CHROME_H = 2 * 48 + 8;
/** Phone, small board's side: two compact player lines + pockets and the board's name. */
const SMALL_INFO_H = 2 * (26 + 2 + 24) + 16 + 8;
const GAP = 8;

interface Props {
  view: BughousePlayerView;
  names: readonly string[];
  legal: readonly BughouseAction[];
  send: (action: BughouseAction) => void;
}

/**
 * Bughouse: your board and your partner's side by side. Your partner's board
 * is turned so they sit at the bottom too — both of you face the same way, as
 * across a real table. Too narrow for two (a phone): one board big and the
 * other small above it, its players beside it; a tap on the small one swaps
 * them. Both always fit the screen — nothing scrolls.
 */
export default function BughouseBoard({ view, names, legal, send }: Props) {
  const [box, { width, height }] = useBox<HTMLDivElement>();
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [premove, setPremove] = useState<string | null>(null);
  const { confirm, confirmDialog } = useConfirm();
  const [focus, setFocus] = useState<0 | 1>(view.board);

  const myBoard = view.board;
  const partnerBoard: 0 | 1 = myBoard === 0 ? 1 : 0;
  const mine = view.boards[myBoard];
  const myTurn = !view.result && mine.fen.split(" ")[1] === view.color;
  const moves = useMemo(() => legal.flatMap((a) => (a.kind === "move" ? [a.uci] : [])), [legal]);
  const droppable = useMemo(
    () => new Set(moves.filter((m) => m.includes("@")).map((m) => m.slice(0, 2))),
    [moves],
  );

  useEffect(() => {
    if (!premove || !myTurn) return;
    if (moves.includes(premove)) send({ kind: "move", uci: premove });
    setPremove(null);
  }, [premove, myTurn, moves, send]);

  // A move on your own board clicks; your partner's board stays quiet.
  const plies = mine.history.length;
  const [heard, setHeard] = useState(plies);
  useEffect(() => {
    if (plies > heard && !readMuted()) {
      const last = mine.history[plies - 1];
      if (last) playSound(soundForSan(last.san, last.captured !== null));
    }
    setHeard(plies);
  }, [plies, heard, mine.history]);

  const sideBySide = width >= SIDE_BY_SIDE_MIN_W;
  const size = Math.max(0, Math.floor(Math.min((width - 24) / 2, height - CHROME_H)));
  // Phone: the small board takes what's left beside its players, the big one the rest.
  const small = Math.floor(
    Math.min(width * 0.4, 168, Math.max(SMALL_INFO_H, (height - BIG_CHROME_H - GAP) * 0.3)),
  );
  const smallRow = Math.max(small, SMALL_INFO_H);
  const big = Math.max(0, Math.floor(Math.min(width, height - BIG_CHROME_H - smallRow - GAP)));
  const bottomOf = (board: 0 | 1): Color => (board === myBoard ? view.color : other(view.color));
  const toMoveOn = (board: 0 | 1): Color =>
    view.boards[board].fen.split(" ")[1] === "b" ? "b" : "w";

  const strip = (board: 0 | 1, c: Color, interactive: boolean, row = false) => {
    const b = view.boards[board];
    const seat = seatAt(board, c);
    const toMove = toMoveOn(board);
    return (
      <div className={row ? "flex min-w-0 items-center gap-2" : "flex min-w-0 flex-col gap-0.5"}>
        <PlayerStrip
          className={row ? "flex-1" : undefined}
          name={names[seat] ?? "Player"}
          color={c}
          isAi={view.aiSeats.includes(seat)}
          thinking={b.aiThinking && toMove === c}
          taken={[]}
          lead={0}
          clock={b.clock}
          disconnected={view.disconnected.includes(seat)}
          toMove={!view.result && toMove === c}
        />
        <PocketTray
          pockets={pocketsOf(b.fen)}
          color={c}
          picked={interactive && c === view.color ? dropKey : null}
          onPick={interactive && c === view.color && myTurn ? setDropKey : undefined}
          droppable={droppable}
        />
      </div>
    );
  };

  // The small board's players: one line each (name, clock) over a small pocket.
  const mini = (which: 0 | 1, c: Color) => {
    const b = view.boards[which];
    const seat = seatAt(which, c);
    const toMove = !view.result && toMoveOn(which) === c;
    return (
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex h-6.5 min-w-0 items-center gap-1.5">
          <span
            aria-hidden
            className={cn(
              "size-2.5 shrink-0 rounded-full ring-1 ring-line-strong",
              c === "w" ? "bg-white" : "bg-surface-900",
              toMove && "ring-2 ring-accent-400",
            )}
          />
          <span className="min-w-0 flex-1 truncate font-semibold text-fg-strong text-xs">
            {names[seat] ?? "Player"}
          </span>
          {b.aiThinking && toMoveOn(which) === c && <Spinner size="sm" aria-label="Thinking" />}
          <ClockDisplay clock={b.clock} color={c} className="min-w-0 px-1.5 py-0 text-sm" />
        </div>
        <PocketTray pockets={pocketsOf(b.fen)} color={c} picked={null} compact />
      </div>
    );
  };

  const board = (which: 0 | 1, px: number, interactive: boolean) => {
    const b = view.boards[which];
    return (
      <div style={{ width: px, height: px }}>
        {px > 0 && (
          <ChessBoard
            // Each board keeps its own instance: a big/small swap never hands
            // one board's pieces to the other.
            key={which}
            bughouse
            className="size-full overflow-hidden rounded-card-md shadow-lg"
            fen={b.fen}
            orientation={bottomOf(which)}
            moves={interactive && myTurn ? moves : []}
            onMove={(uci) => send({ kind: "move", uci })}
            premoveColor={interactive && !view.result && !myTurn ? view.color : null}
            premove={interactive ? premove : null}
            onPremove={interactive ? setPremove : undefined}
            dropKey={interactive ? dropKey : null}
            onDropKeyChange={interactive ? setDropKey : undefined}
            lastMove={b.history.at(-1)?.uci ?? null}
            aria-label={`${BOARD_NAME[which]}, ${toMoveOn(which) === "w" ? "White" : "Black"} to move`}
          />
        )}
      </div>
    );
  };

  const column = (which: 0 | 1) => {
    const bottom = bottomOf(which);
    return (
      <section
        className="flex flex-col gap-1"
        style={{ width: size }}
        aria-label={BOARD_NAME[which]}
      >
        <Eyebrow size="sm" tone="neutral">
          {BOARD_NAME[which]}
          {which === myBoard ? " · you" : " · partner"}
        </Eyebrow>
        {strip(which, other(bottom), which === myBoard)}
        {board(which, size, which === myBoard)}
        {strip(which, bottom, which === myBoard)}
      </section>
    );
  };

  // Phone: the board in focus big (yours playable), the other small above it.
  const focused = focus;
  const aside: 0 | 1 = focused === 0 ? 1 : 0;
  // Your move on your board while it's the small one: the small panel says so.
  const calling = aside === myBoard && myTurn;
  const phone = (
    <div
      className="flex flex-col"
      style={{ width: Math.max(big, Math.min(width, small * 2.2)), gap: GAP }}
    >
      <section
        className="flex min-w-0 items-stretch gap-2"
        aria-label={`${BOARD_NAME[aside]} (small)`}
      >
        <div className="relative shrink-0">
          {board(aside, small, false)}
          {/* biome-ignore lint/correctness/noRestrictedElements: the small board itself is the swap control */}
          <button
            type="button"
            onClick={() => setFocus(aside)}
            aria-label={`Show ${BOARD_NAME[aside]} big`}
            className={cn(
              "absolute inset-0 cursor-pointer rounded-card-md ring-inset focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-400",
              calling && "ring-2 ring-accent-400",
            )}
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-between gap-1">
          {mini(aside, other(bottomOf(aside)))}
          <Eyebrow size="sm" tone={calling ? "accent" : "neutral"}>
            {BOARD_NAME[aside]}
            {aside === myBoard ? (calling ? " · your move" : " · you") : " · partner"}
          </Eyebrow>
          {mini(aside, bottomOf(aside))}
        </div>
      </section>
      <section className="flex flex-col gap-1" aria-label={BOARD_NAME[focused]}>
        {strip(focused, other(bottomOf(focused)), focused === myBoard, true)}
        {board(focused, big, focused === myBoard)}
        {strip(focused, bottomOf(focused), focused === myBoard, true)}
      </section>
    </div>
  );

  const signals = legal.filter(
    (a): a is Extract<BughouseAction, { kind: "signal" }> => a.kind === "signal",
  );
  const resign = legal.find((a) => a.kind === "resign");
  const claimWin = legal.find((a) => a.kind === "claim-win");
  const lastFromPartner = [...view.signals].reverse().find((s) => s.seat === view.partner);
  const onResign = async () => {
    if (!resign) return;
    if (
      await confirm({
        title: "Resign for your team?",
        description: "Both boards end; the other team wins.",
        confirmLabel: "Resign",
      })
    )
      send(resign);
  };
  // Phones: the partner signals stay in view above the bar (fast, real-time
  // taps); Claim victory and Resign go in the ☰ menu.
  const signalChips =
    signals.length > 0 ? (
      <div className="flex gap-1 overflow-x-auto whitespace-nowrap px-1 py-1">
        {signals.map((s) => (
          <Button
            key={s.code}
            size="xs"
            variant="secondary"
            className="shrink-0"
            onClick={() => send(s)}
            title={SIGNAL_TEXT[s.code].tip}
          >
            {SIGNAL_TEXT[s.code].button}
          </Button>
        ))}
      </div>
    ) : null;
  const menu: GameMenuItem[] = [
    ...(claimWin
      ? [
          {
            id: "claim-win",
            label: "Claim victory",
            hint: "An opponent left a minute ago",
            group: "game" as const,
            onSelect: () => send(claimWin),
          },
        ]
      : []),
    ...(resign
      ? [
          {
            id: "resign",
            label: "⚑ Resign",
            group: "game" as const,
            tone: "danger" as const,
            onSelect: () => void onResign(),
          },
        ]
      : []),
  ];

  return (
    <GameScreen
      sidebar={
        <div className="flex flex-col gap-2 text-sm">
          <Eyebrow size="sm" tone="neutral">
            Team talk
          </Eyebrow>
          {view.signals.length === 0 && <p className="text-fg-muted">Nothing yet.</p>}
          <ol className="flex flex-col gap-1">
            {view.signals.map((s) => (
              <li key={`${s.at}-${s.seat}-${s.code}`} className="text-fg-secondary">
                <span className="font-semibold text-fg-primary">
                  {s.seat === view.seat ? "You" : (names[s.seat] ?? "Partner")}
                </span>{" "}
                {SIGNAL_TEXT[s.code].said}
              </li>
            ))}
          </ol>
        </div>
      }
      actionBar={
        <Surface
          variant="raised"
          padding="sm"
          className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 whitespace-nowrap"
        >
          <div className="flex flex-wrap items-center gap-1">
            {signals.map((s) => (
              <Button
                key={s.code}
                size="xs"
                variant="secondary"
                onClick={() => send(s)}
                title={SIGNAL_TEXT[s.code].tip}
              >
                {SIGNAL_TEXT[s.code].button}
              </Button>
            ))}
          </div>
          {lastFromPartner && (
            <span className="sr-only" aria-live="polite">
              Partner {SIGNAL_TEXT[lastFromPartner.code].said}
            </span>
          )}
          <div className="flex items-center gap-2">
            {claimWin && (
              <Button
                size="xs"
                variant="success"
                onClick={() => send(claimWin)}
                title="An opponent left a minute ago — claim the win"
              >
                Claim victory
              </Button>
            )}
            {resign && (
              <Button
                size="xs"
                variant="danger"
                title="Resign for your team"
                onClick={() => void onResign()}
              >
                ⚑ Resign
              </Button>
            )}
          </div>
        </Surface>
      }
      menu={menu}
      notice={signalChips}
    >
      {confirmDialog}
      <div
        ref={box}
        className="flex min-h-0 flex-1 items-center-safe justify-center-safe overflow-hidden"
      >
        {sideBySide ? (
          <div className="flex items-start gap-6">
            {column(myBoard)}
            {column(partnerBoard)}
          </div>
        ) : (
          phone
        )}
      </div>
    </GameScreen>
  );
}
