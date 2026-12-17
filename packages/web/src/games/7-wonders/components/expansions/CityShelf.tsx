import type { SevenWondersPlayerBoardView } from "@boardgames/core/games/7-wonders/machine";
import type { ExpansionFlags } from "@boardgames/core/games/7-wonders/types";
import type { ReactNode } from "react";
import { cn } from "../../../../lib/cn";
import { CARD_ASPECT } from "../../logic/card-art";
import { islandArt, leaderArt } from "../../logic/expansion-art";
import { islandText, leaderText } from "../../logic/expansion-text";
import SpriteCard from "./SpriteCard";

/**
 * What the Leaders / Cities / Armada add to a city beside its cards: the
 * recruited Leaders (and Abu Simbel's, face down), the Islands kept, and the
 * tokens — Diplomacy, Debt, naval Victory and Defeat. One fixed strip, the
 * same height all game, so the board never moves as it fills.
 */
export default function CityShelf({
  player,
  flags,
  mine,
  compact = false,
  className,
}: {
  player: SevenWondersPlayerBoardView;
  flags: ExpansionFlags;
  /** Your own city: your Leaders in hand are yours to count. */
  mine: boolean;
  /** Phones: wraps, smaller cards. */
  compact?: boolean;
  className?: string;
}) {
  const x = player.expansion;
  if (!x) return null;
  const leaders = x.leaders ?? [];
  const entombed = x.entombed ?? [];
  const islands = x.islands ?? [];
  return (
    <div
      className={cn(
        "flex min-w-0 gap-3 rounded-card-xl bg-surface-950/45 px-3 py-2 shadow-inner ring-1 ring-black/50",
        compact ? "flex-col" : "flex-row items-stretch",
        className,
      )}
    >
      {flags.leaders && (
        <Shelf
          title="Leaders"
          note={
            (x.leaderHandCount ?? 0) > 0
              ? `${x.leaderHandCount} in ${mine ? "your" : "their"} hand`
              : undefined
          }
          compact={compact}
          grow
        >
          {leaders.length + entombed.length === 0 ? (
            <Empty>No Leader recruited yet</Empty>
          ) : (
            <>
              {leaders.map((name) => {
                const info = leaderText(name);
                return (
                  <Slot key={name} compact={compact} portrait>
                    <SpriteCard
                      art={leaderArt(name)}
                      label={name}
                      title={`${name} — ${info.text}`}
                    />
                  </Slot>
                );
              })}
              {entombed.map((name) => (
                <Slot key={`tomb-${name}`} compact={compact} portrait>
                  {/* Face down under Abu Simbel: its back, and the name for the record. */}
                  <div
                    className="flex h-full w-full items-end justify-center rounded-card-md bg-gradient-to-b from-stone-300 to-stone-500 p-0.5 shadow ring-1 ring-black/50"
                    style={{ aspectRatio: `${CARD_ASPECT}` }}
                    title={`${name} — entombed under Abu Simbel: twice its cost in VP`}
                  >
                    <span className="truncate text-4xs font-bold uppercase text-stone-900">
                      ⚱ {name}
                    </span>
                  </div>
                </Slot>
              ))}
            </>
          )}
        </Shelf>
      )}
      {flags.armada && (
        <Shelf title="Islands" compact={compact} grow>
          {islands.length === 0 ? (
            <Empty>No Island explored yet</Empty>
          ) : (
            islands.map((name) => (
              <Slot key={name} compact={compact}>
                <SpriteCard
                  art={islandArt(name)}
                  label={name}
                  title={`${name} — ${islandText(name)}`}
                />
              </Slot>
            ))
          )}
        </Shelf>
      )}
      {(flags.cities || flags.armada) && (
        <Shelf title="Tokens" compact={compact}>
          <span className="flex flex-wrap items-center gap-1.5">
            {flags.cities && (
              <>
                <Token
                  tone="diplomacy"
                  value={x.diplomacy ?? 0}
                  label="Diplomacy"
                  title="Diplomacy tokens: each sits out one war"
                />
                <Token
                  tone="debt"
                  value={x.debt ?? 0}
                  label="Debt"
                  title="Debt tokens: −1 VP each at the end"
                />
              </>
            )}
            {flags.armada && (
              <>
                <Token
                  tone="naval"
                  value={x.navalStrength ?? 0}
                  label="Naval"
                  title="Naval strength (the Red Fleet and naval cards)"
                />
                <Token
                  tone="commerce"
                  value={x.commercialLevel ?? 0}
                  label="Trade lvl"
                  title="Commercial level (the Yellow Fleet): Taxes and Pirates take this many coins"
                />
                {(x.navalTokens ?? []).map((t, k) => (
                  <NavalToken
                    // biome-ignore lint/suspicious/noArrayIndexKey: tokens in the order won
                    key={k}
                    value={t}
                  />
                ))}
              </>
            )}
          </span>
        </Shelf>
      )}
    </div>
  );
}

function Shelf({
  title,
  note,
  compact,
  grow = false,
  children,
}: {
  title: string;
  note?: string;
  compact: boolean;
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cn("flex min-h-0 min-w-0 flex-col gap-1", grow && !compact && "flex-1")}>
      <h3 className="flex shrink-0 items-baseline gap-2 text-3xs font-semibold uppercase tracking-label text-fg-muted">
        {title}
        {note && <span className="normal-case tracking-normal text-fg-secondary">{note}</span>}
      </h3>
      <div
        className={cn(
          "flex min-h-0 min-w-0 gap-1.5",
          compact ? "flex-wrap" : "flex-1 items-stretch overflow-hidden",
        )}
      >
        {children}
      </div>
    </section>
  );
}

/** A card's place on the shelf: full height wide, a fixed small size on a phone. */
function Slot({
  compact,
  portrait = false,
  children,
}: {
  compact: boolean;
  portrait?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("shrink-0", compact ? (portrait ? "w-14" : "w-24") : "h-full")}
      style={compact ? undefined : { aspectRatio: `${portrait ? CARD_ASPECT : 1 / CARD_ASPECT}` }}
    >
      {children}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center rounded-card-md border border-dashed border-line-soft px-3 text-2xs text-fg-muted">
      {children}
    </span>
  );
}

const TOKEN_TONE = {
  diplomacy: "from-sky-200 to-sky-500 text-sky-950",
  debt: "from-rose-300 to-rose-700 text-rose-950",
  naval: "from-cyan-300 to-blue-700 text-blue-950",
  commerce: "from-amber-200 to-amber-600 text-amber-950",
} as const;

/** A struck token with a count: what the city holds of one kind. */
export function Token({
  tone,
  value,
  label,
  title,
}: {
  tone: keyof typeof TOKEN_TONE;
  value: number;
  label: string;
  title: string;
}) {
  return (
    <span className="flex items-center gap-1" title={title}>
      <span
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br text-2xs font-bold tabular-nums shadow ring-1 ring-black/50",
          TOKEN_TONE[tone],
          value === 0 && "opacity-50 saturate-50",
        )}
      >
        {value}
      </span>
      <span className="text-4xs font-semibold uppercase tracking-label text-fg-muted">{label}</span>
    </span>
  );
}

/** A naval Victory (blue, its points) or Defeat (dark, its loss) token. */
function NavalToken({ value }: { value: number }) {
  return (
    <span
      className={cn(
        "flex h-6 min-w-6 items-center justify-center rounded-ui-md px-1 text-2xs font-bold tabular-nums shadow ring-1 ring-black/50",
        value > 0
          ? "bg-gradient-to-br from-sky-300 to-blue-700 text-blue-950"
          : "bg-gradient-to-br from-surface-600 to-surface-900 text-rose-200",
      )}
      title={value > 0 ? `Naval Victory: ${value} VP` : `Naval Defeat: ${value} VP`}
    >
      {value > 0 ? `+${value}` : `−${-value}`}
    </span>
  );
}
