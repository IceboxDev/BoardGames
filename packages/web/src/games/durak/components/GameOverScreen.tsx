import type { DurakPlayerView } from "@boardgames/core/games/durak/types";
import { SUIT_SYMBOLS } from "@boardgames/core/games/durak/types";
import { useMemo } from "react";
import { type GameOverAction, GameOverLayout } from "../../../components/game-over";
import { Eyebrow, Surface } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { seatLabels } from "../logic/names";
import { CardFace } from "./Card";

interface GameOverScreenProps {
  view: DurakPlayerView;
  /** Who sat at each seat. */
  names: readonly (string | null)[];
  actions: readonly GameOverAction[];
}

/** One line colour per seat. */
const SEAT_COLORS = ["#7dd3fc", "#fdba74", "#c4b5fd", "#86efac", "#f9a8d4"];

const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

/** The bout each seat went out in, from the log. */
function outBouts(view: DurakPlayerView): Map<number, number> {
  const out = new Map<number, number>();
  for (const e of view.actionLog) if (e.action === "out") out.set(e.playerIndex, e.turn);
  return out;
}

export default function GameOverScreen({ view, names, actions }: GameOverScreenProps) {
  const labels = useMemo(() => seatLabels(view, names), [view, names]);
  const me = view.me;
  const isDraw = view.durak === null;
  const isLoser = view.durak === me;
  const durakName = view.durak === null ? "" : labels[view.durak];
  const bouts = outBouts(view);
  const myPlace = view.outOrder.indexOf(me);

  const headline = isDraw ? "No durak!" : isLoser ? "You are the durak" : "You got out!";
  const subtitle = isDraw
    ? "The last players went out together."
    : isLoser
      ? `Last one holding cards after ${view.turnCount} bouts.`
      : `${myPlace >= 0 ? `Out ${ordinal(myPlace + 1)}` : "Out"} · ${durakName} is the durak.`;
  const finalHand = view.durak !== null ? (view.finalHands?.[view.durak] ?? []) : [];

  return (
    <GameOverLayout
      emoji={isDraw ? "🤝" : isLoser ? "🃏" : "🏆"}
      headline={headline}
      headlineColor={isDraw ? "draw" : isLoser ? "lose" : "win"}
      subtitle={subtitle}
      actions={actions}
      wide
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <Surface className="flex flex-col gap-3 p-4">
          <Eyebrow as="h3" size="sm" tone="neutral">
            Finishing order
          </Eyebrow>
          <ol className="flex flex-col gap-2">
            {view.outOrder.map((seat, i) => (
              <li key={seat} className="flex items-center gap-3">
                <span className="w-8 text-right font-bold tabular-nums text-emerald-400">
                  {ordinal(i + 1)}
                </span>
                <span
                  className={cn("flex-1 truncate", seat === me && "font-semibold text-fg-strong")}
                >
                  {labels[seat]}
                </span>
                <span className="text-xs text-fg-muted">
                  out after bout {bouts.get(seat) ?? view.turnCount}
                </span>
              </li>
            ))}
            {view.durak !== null && (
              <li className="flex items-center gap-3">
                <span className="w-8 text-right text-lg leading-none">🃏</span>
                <span className={cn("flex-1 truncate font-semibold text-rose-400")}>
                  {durakName} — the durak
                </span>
                <span className="text-xs text-fg-muted">
                  {finalHand.length} card{finalHand.length === 1 ? "" : "s"} left
                </span>
              </li>
            )}
          </ol>
          {finalHand.length > 0 && (
            <div className="flex flex-col gap-2">
              <span className="text-xs text-fg-muted">
                {isLoser ? "You were left holding" : `${durakName} was left holding`}
              </span>
              <div className="flex flex-wrap gap-2">
                {finalHand.map((card) => (
                  <CardFace key={card.id} card={card} className="aspect-card w-12" />
                ))}
              </div>
            </div>
          )}
        </Surface>

        <Surface className="flex flex-col gap-3 p-4">
          <Eyebrow as="h3" size="sm" tone="neutral">
            Cards in hand, bout by bout
          </Eyebrow>
          <HandChart view={view} labels={labels} />
        </Surface>

        <Surface className="flex flex-col gap-3 p-4 lg:col-span-2">
          <Eyebrow as="h3" size="sm" tone="neutral">
            The table
          </Eyebrow>
          <SeatStatsTable view={view} labels={labels} />
          <p className="text-xs text-fg-muted">
            {view.config.variant === "perevodnoy" ? "Perevodnoy" : "Podkidnoy"} ·{" "}
            {view.config.throwIn === "all" ? "everyone throws in" : "neighbours throw in"} · trump{" "}
            {SUIT_SYMBOLS[view.trumpSuit]} · {view.turnCount} bouts · {view.discardPile.length}{" "}
            cards beaten off
          </p>
        </Surface>
      </div>
    </GameOverLayout>
  );
}

function SeatStatsTable({ view, labels }: { view: DurakPlayerView; labels: readonly string[] }) {
  const transfers = view.config.variant === "perevodnoy";
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-fg-muted">
          <th className="py-1 font-medium">Player</th>
          <th className="py-1 text-right font-medium">Beat off</th>
          <th className="py-1 text-right font-medium">Took</th>
          <th className="py-1 text-right font-medium">Cards picked up</th>
          {transfers && <th className="py-1 text-right font-medium">Passed on</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {view.players.map((p, seat) => {
          const s = view.stats[seat];
          return (
            <tr key={p.index}>
              <td className="py-1.5">
                <span
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: SEAT_COLORS[seat % SEAT_COLORS.length] }}
                />
                <span className={cn(seat === view.me && "font-semibold text-fg-strong")}>
                  {labels[seat]}
                </span>
              </td>
              <td className="py-1.5 text-right tabular-nums">{s.defended}</td>
              <td className="py-1.5 text-right tabular-nums">{s.taken}</td>
              <td className="py-1.5 text-right tabular-nums">{s.cardsPickedUp}</td>
              {transfers && <td className="py-1.5 text-right tabular-nums">{s.transfers}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const CHART = { w: 520, h: 200, padL: 28, padR: 8, padT: 8, padB: 22 };

/** Each seat's hand size after every bout: who was in trouble, and when. */
function HandChart({ view, labels }: { view: DurakPlayerView; labels: readonly string[] }) {
  const rows = view.handHistory;
  if (rows.length < 2) return <p className="text-sm text-fg-muted">Too short a game to chart.</p>;
  const maxY = Math.max(6, ...rows.flat());
  const iw = CHART.w - CHART.padL - CHART.padR;
  const ih = CHART.h - CHART.padT - CHART.padB;
  const x = (i: number) => CHART.padL + (i / (rows.length - 1)) * iw;
  const y = (v: number) => CHART.padT + ih - (v / maxY) * ih;
  const step = maxY > 24 ? 12 : 6;
  const ticks = Array.from({ length: Math.floor(maxY / step) + 1 }, (_, i) => i * step);
  return (
    <div className="flex flex-col gap-2">
      <svg
        viewBox={`0 0 ${CHART.w} ${CHART.h}`}
        className="w-full"
        role="img"
        aria-label="Cards in hand after each bout"
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={CHART.padL}
              x2={CHART.w - CHART.padR}
              y1={y(t)}
              y2={y(t)}
              className="stroke-line"
              strokeDasharray={t === 6 ? "4 4" : undefined}
            />
            <text
              x={CHART.padL - 6}
              y={y(t) + 4}
              textAnchor="end"
              className="fill-fg-muted text-3xs"
            >
              {t}
            </text>
          </g>
        ))}
        <text
          x={CHART.w - CHART.padR}
          y={CHART.h - 4}
          textAnchor="end"
          className="fill-fg-muted text-3xs"
        >
          bout {rows.length - 1}
        </text>
        {view.players.map((p, seat) => (
          <polyline
            key={p.index}
            fill="none"
            stroke={SEAT_COLORS[seat % SEAT_COLORS.length]}
            strokeWidth={seat === view.me ? 3 : 2}
            strokeLinejoin="round"
            strokeOpacity={seat === view.me ? 1 : 0.8}
            points={rows.map((r, i) => `${x(i)},${y(r[seat] ?? 0)}`).join(" ")}
          />
        ))}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-secondary">
        {view.players.map((p, seat) => (
          <li key={p.index} className="flex items-center gap-1.5">
            <span
              className="inline-block h-0.5 w-4"
              style={{ background: SEAT_COLORS[seat % SEAT_COLORS.length] }}
            />
            {labels[seat]}
          </li>
        ))}
      </ul>
    </div>
  );
}
