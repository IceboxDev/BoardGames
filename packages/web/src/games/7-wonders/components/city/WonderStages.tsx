import type { ExpansionEffect } from "@boardgames/core/games/7-wonders/expansions/types";
import type { SevenWondersPlayerBoardView } from "@boardgames/core/games/7-wonders/machine";
import type { Age, WonderStage, WonderStageEffect } from "@boardgames/core/games/7-wonders/types";
import { motion, useReducedMotion } from "framer-motion";
import type { CSSProperties } from "react";
import { Button } from "../../../../components/ui";
import { cn } from "../../../../lib/cn";
import { AGE_NUMERAL, STAGE_NUMERAL } from "../../card-utils";
import { anyEffectSentence } from "../../logic/expansion-text";
import { CostIcons, EffectIcons } from "../CardBits";
import SevenIcon from "../SevenIcon";

interface Props {
  player: SevenWondersPlayerBoardView;
  stages: readonly WonderStage[];
  stageAges: readonly Age[];
  buildable: boolean;
  blockedReason?: string;
  onBuild?: () => void;
  /** Phones: smaller plaques (see `WonderBoard`'s `compact`). */
  compact?: boolean;
}

/** Gold-leaf letters, inscribed on the dark foot of the painting. */
const GILT: CSSProperties = {
  color: "#f1cf74",
  textShadow: "0 1px 0 rgb(60 35 5 / 0.9), 0 0 10px rgb(245 196 81 / 0.35)",
};

/** A gold rule between two stages, fading out at both ends. */
const RULE =
  "linear-gradient(180deg, transparent, rgb(241 207 116 / 0.55) 30%, rgb(241 207 116 / 0.55) 70%, transparent)";

/** The buildable stage: gold light breathing up from beneath its inscription. */
const BREATH = [
  "radial-gradient(ellipse 70% 80% at 50% 70%, rgb(245 180 60 / 0.18), transparent 70%)",
  "radial-gradient(ellipse 70% 80% at 50% 70%, rgb(245 180 60 / 0.42), transparent 70%)",
] as const;

/** Wonder powers with no icon of their own: an icon and a caption. */
const SPECIAL: Partial<
  Record<WonderStageEffect["kind"], { icon: "discard" | "cards"; caption: string }>
> = {
  "play-discarded": { icon: "discard", caption: "Build from the discard" },
  "free-first-of-color": { icon: "cards", caption: "First of each colour free" },
  "free-first-of-age": { icon: "cards", caption: "First card of each Age free" },
  "free-last-of-age": { icon: "cards", caption: "Last card of each Age free" },
  "play-seventh-card": { icon: "cards", caption: "Play your seventh card" },
};

/** The base game's effect kinds — the ones `EffectIcons` draws. */
const BASE_KINDS: ReadonlySet<string> = new Set<WonderStageEffect["kind"]>([
  "production",
  "points",
  "shields",
  "science",
  "coins",
  "coins-per-card",
  "coins-per-stage",
  "points-per-card",
  "points-per-stage",
  "points-if-wonder-complete",
  "trade-discount",
  "science-wildcard",
  "play-discarded",
  "free-first-of-color",
  "free-first-of-age",
  "free-last-of-age",
  "play-seventh-card",
]);

interface StageInfo {
  i: number;
  stage: WonderStage;
  built: boolean;
  isNext: boolean;
  live: boolean;
  age: Age | undefined;
}

/**
 * The wonder's stages, inscribed along the dark foot of its painting — no
 * panels, just gold numerals and the stage's terms, divided by gold rules,
 * as if lettered onto the board itself. A built stage glows with gold leaf
 * and names its Age; the one the card in your hand can build breathes gold
 * light and builds on click; the stages after it wait, dimmed.
 */
export default function WonderStages({
  player,
  stages,
  stageAges,
  buildable,
  blockedReason,
  onBuild,
  compact = false,
}: Props) {
  const reduced = useReducedMotion();
  // Siracusa builds its stages in any order: `stageOrder` says which, in the order built.
  const order = player.expansion?.stageOrder ?? [];
  const isBuilt = (i: number) => (order.length > 0 ? order.includes(i) : i < player.stagesBuilt);
  let next = 0;
  while (next < stages.length && isBuilt(next)) next++;
  const info: StageInfo[] = stages.map((stage, i) => ({
    i,
    stage,
    built: isBuilt(i),
    isNext: i === next,
    live: i === next && buildable,
    age: order.length > 0 ? stageAges[order.indexOf(i)] : stageAges[i],
  }));

  return (
    <div
      className={cn("relative mt-auto grid", compact ? "px-1.5 pb-2 pt-3" : "px-4 pb-4 pt-8")}
      style={{
        gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))`,
        background:
          "linear-gradient(0deg, rgb(8 6 4 / 0.94) 0%, rgb(8 6 4 / 0.8) 55%, transparent 100%)",
      }}
    >
      {info.map((s, k) => {
        const key = `${s.i}-${s.stage.effects.map((e) => e.kind).join(",")}`;
        const body = (
          <div
            className={cn("relative flex h-full w-full", compact ? "min-h-12" : "min-h-[4.5rem]")}
          >
            {k > 0 && <span aria-hidden className="w-px shrink-0" style={{ background: RULE }} />}
            <div
              className={cn(
                "relative flex flex-1 flex-col gap-1",
                compact ? "mx-1.5" : "mx-3",
                !s.built && !s.isNext && "opacity-55",
              )}
            >
              {s.built && (
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      "radial-gradient(ellipse at 50% 65%, rgb(241 190 80 / 0.3), transparent 70%)",
                  }}
                />
              )}
              {s.live && (
                <motion.span
                  aria-hidden
                  className="pointer-events-none absolute -inset-x-2 -inset-y-1"
                  initial={false}
                  animate={{ background: reduced ? BREATH[1] : [BREATH[0], BREATH[1], BREATH[0]] }}
                  transition={
                    reduced
                      ? undefined
                      : { duration: 1.8, repeat: Number.POSITIVE_INFINITY, ease: "easeInOut" }
                  }
                />
              )}
              <StageBody s={s} compact={compact} />
            </div>
          </div>
        );
        if (s.live && onBuild) {
          return (
            <Button
              key={key}
              variant="plain"
              bleed
              onClick={onBuild}
              title={`Build stage ${STAGE_NUMERAL[s.i]} with the selected card (W)`}
              aria-label={`Build wonder stage ${s.i + 1} with the selected card`}
              className="h-full min-w-0 text-left"
            >
              {body}
            </Button>
          );
        }
        return (
          <div
            key={key}
            className="h-full min-w-0"
            title={s.isNext && blockedReason ? blockedReason : s.built ? "Built" : undefined}
          >
            {body}
          </div>
        );
      })}
    </div>
  );
}

/** Numeral, cost (or the Age it was built in) and what the stage gives. */
function StageBody({ s, compact }: { s: StageInfo; compact: boolean }) {
  const special = s.stage.effects.flatMap((e) => {
    const sp = SPECIAL[e.kind];
    return sp ? [{ kind: e.kind, ...sp }] : [];
  });
  const plain = s.stage.effects.filter((e) => !SPECIAL[e.kind] && BASE_KINDS.has(e.kind));
  // The expansion boards' powers (Leaders, Cities, Armada) have no icon here: their words.
  const worded = s.stage.effects.filter((e) => !BASE_KINDS.has(e.kind));
  return (
    <>
      <div className="relative flex items-center justify-between gap-2">
        <span
          className={cn("font-fantasy font-bold leading-none", compact ? "text-base" : "text-xl")}
          style={GILT}
        >
          {STAGE_NUMERAL[s.i]}
        </span>
        {s.built ? (
          <span
            className="flex items-center gap-1 font-fantasy text-3xs font-bold uppercase tracking-label"
            style={GILT}
          >
            <span
              aria-hidden
              className="flex h-4 w-4 items-center justify-center rounded-full text-4xs text-amber-50"
              style={{
                background: "radial-gradient(circle at 35% 30%, #f7d774, #b07a12 70%)",
                boxShadow: "0 1px 2px rgb(60 35 5 / 0.6)",
              }}
            >
              ✓
            </span>
            {s.age ? `Age ${AGE_NUMERAL[s.age]}` : "Built"}
          </span>
        ) : (
          // The cost in a dark well edged with gold, legible over any painting.
          <span
            className="flex min-w-0 items-center rounded-full px-1.5 py-0.5"
            style={{
              background: "rgb(0 0 0 / 0.55)",
              boxShadow: "inset 0 0 0 1px rgb(241 207 116 / 0.3)",
            }}
          >
            <CostIcons
              cost={s.stage.cost}
              size={compact ? "xs" : "sm"}
              className="flex-wrap justify-end"
            />
          </span>
        )}
      </div>
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center gap-0.5">
        {plain.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {plain.map((e, k) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a stage's effects never reorder
              <EffectIcons key={k} effect={e} size={compact ? "md" : "lg"} />
            ))}
          </div>
        )}
        {worded.map((e, k) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a stage's effects never reorder
            key={`w${k}`}
            className={cn(
              "line-clamp-2 text-center font-fantasy font-bold leading-tight",
              compact ? "text-4xs" : "text-3xs",
            )}
            style={GILT}
          >
            {anyEffectSentence(e as ExpansionEffect)}
          </span>
        ))}
        {special.map(({ kind, icon, caption }) => (
          <span
            key={kind}
            className={cn(
              "flex items-center gap-1.5 text-center font-fantasy font-bold leading-tight",
              compact ? "text-3xs" : "text-xs",
            )}
            style={GILT}
          >
            <SevenIcon
              name={icon}
              className={cn("shrink-0 drop-shadow", compact ? "h-4 w-4" : "h-5 w-5")}
            />
            {caption}
          </span>
        ))}
      </div>
    </>
  );
}
