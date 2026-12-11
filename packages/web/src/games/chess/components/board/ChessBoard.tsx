import {
  fileOf,
  findKing,
  inCheck,
  parseSquare,
  rankOf,
  squareName,
} from "@boardgames/core/games/chess/engine/board";
import { parseFen } from "@boardgames/core/games/chess/engine/fen";
import type { Color, PieceChar, Position } from "@boardgames/core/games/chess/engine/types";
import { motion, useReducedMotion } from "framer-motion";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { BoardLayer, BoardSurface } from "../../../../components/board";
import { boardSpring } from "../../../../components/board/motion";
import { type MoveMap, moveMap, movesBetween, premoveMap, uciFrom, uciTo } from "../../logic/moves";
import { BOARD_COLORS, BOARD_SIZE, SQUARE } from "./palette";
import { type IdUpdate, trackIds } from "./piece-ids";
import { PIECE_URL, pieceName } from "./pieces";

export interface BoardArrow {
  readonly from: string;
  readonly to: string;
  /**
   * lichess's brushes. Engine lines: `best` (the engine's first line, pale
   * blue) and `alt` (its other lines, pale grey, thinner the worse they are).
   * `hint` is the move to learn or the answer revealed (green, as lichess's
   * practice). The opening trainer's three kinds of move: `pick` your move
   * (yellow), `engine` the engine's (blue), `popular` the database's (green).
   * `user` is an arrow drawn on the board (green, as on lichess).
   */
  readonly tone: "best" | "alt" | "hint" | "user" | "pick" | "engine" | "popular";
  /** The one that matters most (the trainer: the engine's best) — the others drawn thinner. */
  readonly emphasis?: boolean;
  /** Width, 0–1 (lichess scales an engine line by how much worse it is than the best). */
  readonly scale?: number;
}

export interface ChessBoardProps {
  readonly fen: string;
  /** The colour at the bottom of the board. */
  readonly orientation: Color;
  /** Moves the viewer may play right now (UCI). Empty: nothing to play. */
  readonly moves: readonly string[];
  readonly onMove?: (uci: string) => void;
  /**
   * The viewer's colour while it is the opponent's turn: pieces of this colour
   * can be pre-moved (`onPremove`). `null` turns premoves off.
   */
  readonly premoveColor?: Color | null;
  readonly premove?: string | null;
  readonly onPremove?: (uci: string | null) => void;
  readonly lastMove?: string | null;
  readonly arrows?: readonly BoardArrow[];
  /** Bughouse: the pocket piece picked to drop (`"N@"`), chosen outside the board. */
  readonly dropKey?: string | null;
  readonly onDropKeyChange?: (key: string | null) => void;
  readonly bughouse?: boolean;
  /**
   * Keyboard play (a square cursor, Enter to pick up and put down). Off for
   * boards whose page owns the keys — the opening trainer's ← / → step through
   * the line and nothing else.
   */
  readonly keyboard?: boolean;
  /**
   * A left press on a board with nothing to play or premove — the live game
   * board while you browse back through the moves uses it to return to now.
   */
  readonly onInertPress?: () => void;
  /** A move's grade drawn on its square's corner (the review board). */
  readonly squareBadge?: {
    readonly square: string;
    readonly text: string;
    readonly tone: "best" | "inaccuracy" | "mistake" | "blunder";
  } | null;
  readonly "aria-label"?: string;
  readonly className?: string;
}

/** Square index → top-left corner in board units, for this orientation. */
function corner(sq: number, orientation: Color): { x: number; y: number } {
  const col = orientation === "w" ? fileOf(sq) : 7 - fileOf(sq);
  const row = orientation === "w" ? 7 - rankOf(sq) : rankOf(sq);
  return { x: col * SQUARE, y: row * SQUARE };
}

function squareAtPoint(x: number, y: number, orientation: Color): number | null {
  if (x < 0 || y < 0 || x >= BOARD_SIZE || y >= BOARD_SIZE) return null;
  const col = Math.floor(x / SQUARE);
  const row = Math.floor(y / SQUARE);
  const file = orientation === "w" ? col : 7 - col;
  const rank = orientation === "w" ? 7 - row : row;
  return rank * 8 + file;
}

const center = (sq: number, orientation: Color) => {
  const c = corner(sq, orientation);
  return { x: c.x + SQUARE / 2, y: c.y + SQUARE / 2 };
};

function safePosition(fen: string, bughouse: boolean): Position | null {
  try {
    return parseFen(fen, { bughouse });
  } catch {
    return null;
  }
}

interface Drag {
  readonly from: string;
  readonly piece: PieceChar;
  readonly x: number;
  readonly y: number;
  readonly moved: boolean;
  /** Pressed on the piece that was already selected: let go without moving to deselect it. */
  readonly reselect: boolean;
}

interface Promotion {
  readonly from: string;
  readonly to: number;
  readonly options: readonly string[];
  /** Dragged there: the piece waits on the square while you pick. */
  readonly viaDrag: boolean;
}

/** A dragged move waiting for its position: the piece stays where it was dropped. */
interface Landing {
  readonly from: string;
  readonly to: string;
  /** The position it was dropped in. */
  readonly fen: string;
}

/** How long a dropped piece waits for its position before going home (a refused move). */
const LANDING_WAIT_MS = 1500;
const INSTANT = { duration: 0 } as const;
/** A taken piece: it waits while the mover travels, then fades. */
const CAPTURE_FADE = { opacity: { delay: 0.18, duration: 0.12, ease: "easeOut" } } as const;

const PROMOTION_ORDER = ["q", "n", "r", "b"];
const SQUARES: readonly number[] = Array.from({ length: 64 }, (_, sq) => sq);
const EIGHT: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7];

/**
 * The chess board: an 800×800 SVG on the shared `BoardSurface`. Click a piece
 * then a square, or drag; promotions open a picker on the board. Keyboard:
 * arrows move a cursor, Enter/Space picks up and puts down, Esc lets go.
 * Right-drag draws an arrow; any left click clears them.
 */
export default function ChessBoard({
  fen,
  orientation,
  moves,
  onMove,
  premoveColor = null,
  premove = null,
  onPremove,
  lastMove = null,
  arrows = [],
  dropKey = null,
  onDropKeyChange,
  bughouse = false,
  keyboard = true,
  onInertPress,
  squareBadge = null,
  "aria-label": ariaLabel = "Chess board",
  className,
}: ChessBoardProps) {
  const reduceMotion = useReducedMotion();
  const checkId = useId();
  const position = useMemo(() => safePosition(fen, bughouse), [fen, bughouse]);
  const board = position?.board ?? [];

  const idsRef = useRef<IdUpdate | null>(null);
  if (position && idsRef.current?.fen !== fen) {
    idsRef.current = trackIds(idsRef.current, fen, position.board, lastMove);
  }
  const ids = idsRef.current?.ids ?? [];
  // The piece the last move took, drawn until the mover lands (this position only).
  const captured = idsRef.current?.fen === fen ? idsRef.current.captured : null;

  // Turning the board places the pieces; they never fly across it.
  const turnedRef = useRef(orientation);
  const turned = turnedRef.current !== orientation;
  useEffect(() => {
    turnedRef.current = orientation;
  }, [orientation]);
  const placeInstantly = reduceMotion === true || turned;

  const playing = moves.length > 0;
  const active: MoveMap = useMemo(() => {
    if (playing) return moveMap(moves);
    if (premoveColor && onPremove) return premoveMap(fen, premoveColor, bughouse);
    return new Map();
  }, [playing, moves, premoveColor, onPremove, fen, bughouse]);

  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const [landing, setLanding] = useState<Landing | null>(null);

  // The dropped piece's position came (or never will): let it go.
  useEffect(() => {
    if (!landing) return;
    if (landing.fen !== fen) {
      setLanding(null);
      return;
    }
    const t = setTimeout(() => setLanding(null), LANDING_WAIT_MS);
    return () => clearTimeout(t);
  }, [landing, fen]);
  const [cursor, setCursor] = useState<number>(orientation === "w" ? 12 : 52);
  const [focused, setFocused] = useState(false);
  // The cursor is for keyboard play: hidden after a click, shown on a key press.
  const [usingKeys, setUsingKeys] = useState(false);
  const [userArrows, setUserArrows] = useState<{ from: number; to: number }[]>([]);
  const rightFrom = useRef<number | null>(null);
  const layerRef = useRef<SVGGElement | null>(null);

  // A pocket piece picked outside the board acts as the selection.
  const from = dropKey ?? selected;

  const toLocal = useCallback((e: { clientX: number; clientY: number }) => {
    const svg = layerRef.current?.ownerSVGElement;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  }, []);

  const clearSelection = useCallback(() => {
    setSelected(null);
    onDropKeyChange?.(null);
  }, [onDropKeyChange]);

  const commit = useCallback(
    (uci: string, viaDrag = false) => {
      clearSelection();
      setPromotion(null);
      if (playing) {
        // A dropped piece stays where it was dropped; premoves wait at home.
        if (viaDrag) setLanding({ from: uci.slice(0, 2), to: uci.slice(2, 4), fen });
        onMove?.(uci);
      } else onPremove?.(uci);
    },
    [clearSelection, playing, onMove, onPremove, fen],
  );

  const selectable = useCallback(
    (sq: number) => {
      const p = board[sq];
      return !!p && active.has(squareName(sq));
    },
    [board, active],
  );

  /** Try to move the current selection to `sq`. Returns whether it was handled. */
  const tryMove = useCallback(
    (origin: string, sq: number, viaDrag = false): boolean => {
      const candidates = movesBetween(active, origin, squareName(sq));
      if (candidates.length === 0) return false;
      if (candidates.length === 1) {
        commit(candidates[0] ?? "", viaDrag);
        return true;
      }
      // Several moves to one square are the promotion choices.
      const options = [...candidates].sort(
        (a, b) => PROMOTION_ORDER.indexOf(a.slice(4)) - PROMOTION_ORDER.indexOf(b.slice(4)),
      );
      setPromotion({ from: origin, to: sq, options, viaDrag });
      return true;
    },
    [active, commit],
  );

  const press = useCallback(
    (sq: number) => {
      if (promotion) return;
      if (from && tryMove(from, sq)) return;
      if (selectable(sq)) {
        onDropKeyChange?.(null);
        setSelected(squareName(sq));
        return;
      }
      if (!playing && premove) onPremove?.(null);
      clearSelection();
    },
    [
      promotion,
      from,
      tryMove,
      selectable,
      onDropKeyChange,
      playing,
      premove,
      onPremove,
      clearSelection,
    ],
  );

  const onPointerDown = (e: PointerEvent<SVGRectElement>) => {
    setUsingKeys(false);
    if (e.button === 0 && onInertPress && !playing && !(premoveColor && onPremove)) {
      onInertPress();
      return;
    }
    const p = toLocal(e);
    if (!p) return;
    const sq = squareAtPoint(p.x, p.y, orientation);
    if (sq === null) return;
    if (e.button === 2) {
      rightFrom.current = sq;
      return;
    }
    if (e.button !== 0) return;
    setUserArrows([]);
    const piece = board[sq];
    const wasSelected = from;
    // The selected piece again: keep it while it might be dragged; a plain
    // click lets go of it (on pointer-up).
    const reselect = !dropKey && selected === squareName(sq);
    if (!reselect) press(sq);
    if (
      piece &&
      selectable(sq) &&
      !(wasSelected && movesBetween(active, wasSelected, squareName(sq)).length)
    ) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ from: squareName(sq), piece, x: p.x, y: p.y, moved: false, reselect });
    } else if (reselect) {
      clearSelection();
    }
  };

  const onPointerMove = (e: PointerEvent<SVGRectElement>) => {
    if (!drag) return;
    const p = toLocal(e);
    if (!p) return;
    const moved = drag.moved || Math.hypot(p.x - drag.x, p.y - drag.y) > 6;
    setDrag({ ...drag, x: p.x, y: p.y, moved });
  };

  const onPointerUp = (e: PointerEvent<SVGRectElement>) => {
    const p = toLocal(e);
    const sq = p ? squareAtPoint(p.x, p.y, orientation) : null;
    if (e.button === 2) {
      const start = rightFrom.current;
      rightFrom.current = null;
      if (start !== null && sq !== null && sq !== start) {
        setUserArrows((list) => {
          const exists = list.some((a) => a.from === start && a.to === sq);
          return exists
            ? list.filter((a) => !(a.from === start && a.to === sq))
            : [...list, { from: start, to: sq }];
        });
      } else if (start !== null && sq === start) {
        // A right-click on one square rings it, as on lichess; again takes the ring off.
        setUserArrows((list) =>
          list.some((a) => a.from === sq && a.to === sq)
            ? list.filter((a) => !(a.from === sq && a.to === sq))
            : [...list, { from: sq, to: sq }],
        );
      }
      return;
    }
    if (drag?.moved) {
      if (sq !== null && squareName(sq) !== drag.from && !tryMove(drag.from, sq, true))
        clearSelection();
    } else if (drag?.reselect) {
      clearSelection();
    }
    setDrag(null);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    setUsingKeys(true);
    const step = (df: number, dr: number) => {
      // Arrow keys follow the screen, so flip them for Black's view.
      const sign = orientation === "w" ? 1 : -1;
      const f = Math.min(7, Math.max(0, fileOf(cursor) + df * sign));
      const r = Math.min(7, Math.max(0, rankOf(cursor) + dr * sign));
      setCursor(r * 8 + f);
    };
    switch (e.key) {
      case "ArrowUp":
        step(0, 1);
        break;
      case "ArrowDown":
        step(0, -1);
        break;
      case "ArrowLeft":
        step(-1, 0);
        break;
      case "ArrowRight":
        step(1, 0);
        break;
      case "Enter":
      case " ":
        if (promotion) commit(promotion.options[0] ?? "");
        else if (!dropKey && selected === squareName(cursor)) clearSelection();
        else press(cursor);
        break;
      case "Escape":
        setPromotion(null);
        clearSelection();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  const checkSquare =
    position && inCheck(position) ? findKing(position.board, position.turn) : null;
  const targets = from ? (active.get(from) ?? []) : [];
  const premoveSquares = premove
    ? [uciFrom(premove), uciTo(premove)].flatMap((s) => {
        const sq = s ? parseSquare(s) : null;
        return sq === null ? [] : [sq];
      })
    : [];
  const lastSquares =
    lastMove != null
      ? [uciFrom(lastMove), uciTo(lastMove)].flatMap((s) => {
          const sq = s ? parseSquare(s) : null;
          return sq === null ? [] : [sq];
        })
      : [];
  const selectedSq = selected ? parseSquare(selected) : null;
  // A dragged move: the piece waits on its drop square, then its position
  // arrives with the piece already there.
  const waitingFrom = landing && landing.fen === fen ? parseSquare(landing.from) : null;
  const landTo = landing ? parseSquare(landing.to) : null;
  const justLanded =
    landing !== null &&
    landing.fen !== fen &&
    lastMove?.startsWith(landing.from + landing.to) === true;
  // A dropped capture has shown its result already: no taken piece to fade.
  const ghost = captured && !justLanded && waitingFrom === null ? captured : null;

  const anyStrong = arrows.some((a) => a.emphasis === true);
  const allArrows = [
    ...arrows.flatMap((a) => {
      const f = parseSquare(a.from);
      const t = parseSquare(a.to);
      // Beside a marked arrow the others are drawn thinner.
      const scale = a.scale ?? (anyStrong && !a.emphasis ? 0.7 : 1);
      return f === null || t === null ? [] : [{ from: f, to: t, tone: a.tone, scale }];
    }),
    ...userArrows.map((a) => ({ ...a, tone: "user" as const, scale: 1 })),
  ];

  return (
    <BoardSurface
      viewBox={{ x: 0, y: 0, width: BOARD_SIZE, height: BOARD_SIZE }}
      aria-label={ariaLabel}
      className={className}
      svgProps={{
        ...(keyboard
          ? {
              tabIndex: 0,
              onKeyDown,
              onFocus: () => setFocused(true),
              onBlur: () => setFocused(false),
              // Only Tab focuses the board: a mouse press leaves the page's own
              // keys (← → through the moves, F to flip) working.
              onMouseDown: (e) => e.preventDefault(),
              // The page's keys stand aside while the square cursor is in use.
              "data-board-keys": focused && usingKeys ? "on" : "off",
            }
          : {}),
        onContextMenu: (e) => e.preventDefault(),
        style: { touchAction: "none", outline: "none", userSelect: "none" },
      }}
    >
      <BoardLayer name="squares">
        {SQUARES.map((sq) => {
          const { x, y } = corner(sq, orientation);
          const light = (fileOf(sq) + rankOf(sq)) % 2 === 1;
          return (
            <rect
              key={sq}
              x={x}
              y={y}
              width={SQUARE}
              height={SQUARE}
              fill={light ? BOARD_COLORS.light : BOARD_COLORS.dark}
            />
          );
        })}
      </BoardLayer>

      <BoardLayer name="coords">
        {EIGHT.map((i) => {
          const fileSq = orientation === "w" ? i : 7 - i; // bottom row, left to right
          const bottomSq = orientation === "w" ? fileSq : 56 + fileSq;
          const lightBottom = (fileOf(bottomSq) + rankOf(bottomSq)) % 2 === 1;
          const leftSq = orientation === "w" ? (7 - i) * 8 : i * 8 + 7;
          const lightLeft = (fileOf(leftSq) + rankOf(leftSq)) % 2 === 1;
          return (
            <g
              key={i}
              aria-hidden
              fontSize={18}
              fontWeight={700}
              fontFamily="ui-sans-serif, system-ui"
            >
              <text
                x={i * SQUARE + SQUARE - 6}
                y={BOARD_SIZE - 6}
                textAnchor="end"
                fill={lightBottom ? BOARD_COLORS.coordOnLight : BOARD_COLORS.coordOnDark}
              >
                {"abcdefgh"[orientation === "w" ? i : 7 - i]}
              </text>
              <text
                x={5}
                y={i * SQUARE + 20}
                fill={lightLeft ? BOARD_COLORS.coordOnLight : BOARD_COLORS.coordOnDark}
              >
                {orientation === "w" ? 8 - i : i + 1}
              </text>
            </g>
          );
        })}
      </BoardLayer>

      <BoardLayer name="highlights">
        {lastSquares.map((sq) => {
          const { x, y } = corner(sq, orientation);
          return (
            <rect
              key={`last-${sq}`}
              x={x}
              y={y}
              width={SQUARE}
              height={SQUARE}
              fill={BOARD_COLORS.lastMove}
            />
          );
        })}
        {premoveSquares.map((sq) => {
          const { x, y } = corner(sq, orientation);
          return (
            <rect
              key={`pre-${sq}`}
              x={x}
              y={y}
              width={SQUARE}
              height={SQUARE}
              fill={BOARD_COLORS.premove}
            />
          );
        })}
        {selectedSq !== null && (
          <rect
            {...corner(selectedSq, orientation)}
            width={SQUARE}
            height={SQUARE}
            fill={BOARD_COLORS.selected}
          />
        )}
        {checkSquare !== null && checkSquare >= 0 && (
          <circle
            cx={center(checkSquare, orientation).x}
            cy={center(checkSquare, orientation).y}
            r={SQUARE * 0.48}
            fill={`url(#${checkId})`}
          />
        )}
        <defs>
          <radialGradient id={checkId}>
            <stop offset="0%" stopColor={BOARD_COLORS.check} />
            <stop offset="70%" stopColor={BOARD_COLORS.check} stopOpacity={0.4} />
            <stop offset="100%" stopColor={BOARD_COLORS.check} stopOpacity={0} />
          </radialGradient>
        </defs>
      </BoardLayer>

      <BoardLayer name="pieces">
        {/* The piece just taken stays under the mover, then fades as it lands. */}
        {ghost &&
          (() => {
            const { x, y } = corner(ghost.sq, orientation);
            return (
              <motion.g
                key={ghost.id}
                initial={false}
                animate={{ x, y, opacity: 0 }}
                transition={placeInstantly ? INSTANT : CAPTURE_FADE}
                pointerEvents="none"
              >
                <image href={PIECE_URL[ghost.piece]} width={SQUARE} height={SQUARE} aria-hidden />
              </motion.g>
            );
          })()}
        {board.map((piece, sq) => {
          if (!piece) return null;
          // Waiting for a dropped capture's position: the taken piece is already gone.
          if (waitingFrom !== null && sq === landTo) return null;
          const id = ids[sq];
          const held = sq === waitingFrom;
          const { x, y } = corner(held && landTo !== null ? landTo : sq, orientation);
          const dragging = drag?.moved && drag.from === squareName(sq);
          const instant = placeInstantly || held || (justLanded && sq === landTo);
          return (
            <motion.g
              key={id ?? `sq-${sq}`}
              initial={false}
              animate={{ x, y, opacity: dragging ? 0.35 : 1 }}
              transition={instant ? INSTANT : boardSpring}
            >
              <image
                href={PIECE_URL[piece]}
                width={SQUARE}
                height={SQUARE}
                aria-label={pieceName(piece)}
              />
            </motion.g>
          );
        })}
      </BoardLayer>

      <BoardLayer name="targets">
        {targets.map((uci) => {
          const sq = parseSquare(uciTo(uci));
          if (sq === null) return null;
          const c = center(sq, orientation);
          return board[sq] ? (
            <circle
              key={uci}
              cx={c.x}
              cy={c.y}
              r={SQUARE * 0.44}
              fill="none"
              stroke={BOARD_COLORS.legalDot}
              strokeWidth={8}
            />
          ) : (
            <circle key={uci} cx={c.x} cy={c.y} r={SQUARE * 0.15} fill={BOARD_COLORS.legalDot} />
          );
        })}
      </BoardLayer>

      {/* Over the pieces and see-through, as on lichess. */}
      <BoardLayer name="arrows">
        {allArrows.map((a) => {
          const look = ARROW_LOOK[a.tone];
          const key = `${a.from}-${a.to}-${a.tone}`;
          if (a.from === a.to) {
            const c = center(a.from, orientation);
            const width = (SQUARE / 16) * a.scale;
            return (
              <circle
                key={key}
                cx={c.x}
                cy={c.y}
                r={SQUARE / 2 - width / 2}
                fill="none"
                stroke={look.color}
                strokeWidth={width}
                opacity={look.opacity}
                pointerEvents="none"
              />
            );
          }
          return (
            <path
              key={key}
              d={arrowPath(center(a.from, orientation), center(a.to, orientation), a.scale)}
              fill={look.color}
              opacity={look.opacity}
              pointerEvents="none"
            />
          );
        })}
      </BoardLayer>

      {squareBadge && <SquareBadge badge={squareBadge} orientation={orientation} />}

      {focused && usingKeys && (
        <rect
          {...corner(cursor, orientation)}
          width={SQUARE}
          height={SQUARE}
          fill="none"
          stroke={BOARD_COLORS.cursor}
          strokeWidth={6}
          pointerEvents="none"
        />
      )}

      {/* The hit area for every pointer gesture. */}
      <g ref={layerRef}>
        <rect
          x={0}
          y={0}
          width={BOARD_SIZE}
          height={BOARD_SIZE}
          fill="transparent"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => setDrag(null)}
        />
      </g>

      {drag?.moved && (
        <image
          href={PIECE_URL[drag.piece]}
          x={drag.x - SQUARE * 0.55}
          y={drag.y - SQUARE * 0.55}
          width={SQUARE * 1.1}
          height={SQUARE * 1.1}
          pointerEvents="none"
        />
      )}

      {promotion && (
        <PromotionPicker
          promotion={promotion}
          orientation={orientation}
          color={position?.turn === "b" ? "b" : "w"}
          premoveColor={playing ? null : premoveColor}
          onPick={(uci) => commit(uci, promotion.viaDrag)}
          onCancel={() => {
            setPromotion(null);
            clearSelection();
          }}
        />
      )}
    </BoardSurface>
  );
}

const BADGE_FILL = {
  best: BOARD_COLORS.gradeBest,
  inaccuracy: BOARD_COLORS.gradeInaccuracy,
  mistake: BOARD_COLORS.gradeMistake,
  blunder: BOARD_COLORS.gradeBlunder,
} as const;

/** A grade mark in a square's top-right corner, over the piece. */
function SquareBadge({
  badge,
  orientation,
}: {
  badge: NonNullable<ChessBoardProps["squareBadge"]>;
  orientation: Color;
}) {
  const sq = parseSquare(badge.square);
  if (sq === null) return null;
  const { x, y } = corner(sq, orientation);
  const cx = x + SQUARE - 18;
  const cy = y + 18;
  return (
    <g pointerEvents="none" aria-hidden>
      <circle
        cx={cx}
        cy={cy}
        r={17}
        fill={BADGE_FILL[badge.tone]}
        stroke={BOARD_COLORS.gradeInk}
        strokeWidth={2}
      />
      <text
        x={cx}
        y={cy + 6}
        textAnchor="middle"
        fontSize={badge.text.length > 1 ? 15 : 18}
        fontWeight={800}
        fontFamily="ui-sans-serif, system-ui"
        fill={BOARD_COLORS.gradeInk}
      >
        {badge.text}
      </text>
    </g>
  );
}

function PromotionPicker({
  promotion,
  orientation,
  color,
  premoveColor,
  onPick,
  onCancel,
}: {
  promotion: Promotion;
  orientation: Color;
  color: Color;
  premoveColor: Color | null;
  onPick: (uci: string) => void;
  onCancel: () => void;
}) {
  const mover = premoveColor ?? color;
  const { x, y } = corner(promotion.to, orientation);
  // The column grows from the promotion square toward the board's middle.
  const down = y === 0;
  return (
    <g>
      <rect
        x={0}
        y={0}
        width={BOARD_SIZE}
        height={BOARD_SIZE}
        fill={BOARD_COLORS.pickerScrim}
        onPointerDown={onCancel}
      />
      {promotion.options.map((uci, i) => {
        const type = uci.slice(4);
        const piece = (mover === "w" ? type.toUpperCase() : type) as PieceChar;
        const ty = down ? y + i * SQUARE : y - i * SQUARE;
        return (
          // biome-ignore lint/a11y/useSemanticElements: SVG has no <button>; this group is the button.
          <g
            key={uci}
            role="button"
            tabIndex={-1}
            aria-label={`Promote to ${pieceName(piece).split(" ")[1]}`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onPick(uci);
            }}
            style={{ cursor: "pointer" }}
          >
            <circle
              cx={x + SQUARE / 2}
              cy={ty + SQUARE / 2}
              r={SQUARE * 0.48}
              fill={BOARD_COLORS.pickerTile}
            />
            <image
              href={PIECE_URL[piece]}
              x={x + 5}
              y={ty + 5}
              width={SQUARE - 10}
              height={SQUARE - 10}
            />
          </g>
        );
      })}
    </g>
  );
}

// lichess's brushes (lichess-org/mobile `ShapeColor`, analysis_board.dart):
// drawn shapes at alpha 0xAA, the engine's lines at 0x66.
const ARROW_LOOK: Record<BoardArrow["tone"], { color: string; opacity: number }> = {
  best: { color: BOARD_COLORS.arrowBlue, opacity: 0.4 },
  alt: { color: BOARD_COLORS.arrowGrey, opacity: 0.4 },
  hint: { color: BOARD_COLORS.arrowGreen, opacity: 0.67 },
  user: { color: BOARD_COLORS.arrowGreen, opacity: 0.67 },
  pick: { color: BOARD_COLORS.arrowYellow, opacity: 0.67 },
  engine: { color: BOARD_COLORS.arrowBlue, opacity: 0.67 },
  popular: { color: BOARD_COLORS.arrowGreen, opacity: 0.67 },
};

// An arrow as one closed outline (shaft and head together), so a translucent
// fill never overlaps itself. lichess's geometry (flutter-chessground
// `_ArrowPainter`), in square units at full scale: the shaft is 1/4 wide and
// starts 1/3 out from the moving piece's centre, so the piece stays readable;
// the head is 0.48 along each side at 36° to the shaft, its tip on the target
// square's centre.
const SHAFT_HALF = SQUARE / 8;
const START_GAP = SQUARE / 3;
const HEAD_SIDE = SQUARE * 0.48;
const HEAD_ANGLE = Math.PI / 5;

function arrowPath(
  from: { x: number; y: number },
  to: { x: number; y: number },
  /** Width scale, 0–1 (the head scales with it; the length doesn't). */
  scale = 1,
): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return "";
  const ux = dx / len;
  const uy = dy / len;
  // Perpendicular.
  const px = -uy;
  const py = ux;
  const shaft = SHAFT_HALF * scale;
  const headHalf = HEAD_SIDE * scale * Math.sin(HEAD_ANGLE);
  const headLen = HEAD_SIDE * scale * Math.cos(HEAD_ANGLE);
  const at = (along: number, side: number) =>
    `${(from.x + ux * along + px * side).toFixed(1)},${(from.y + uy * along + py * side).toFixed(1)}`;
  const neck = len - headLen;
  const start = Math.min(START_GAP, neck);
  return [
    `M${at(start, shaft)}`,
    `L${at(neck, shaft)}`,
    `L${at(neck, headHalf)}`,
    `L${at(len, 0)}`,
    `L${at(neck, -headHalf)}`,
    `L${at(neck, -shaft)}`,
    `L${at(start, -shaft)}`,
    "Z",
  ].join(" ");
}
