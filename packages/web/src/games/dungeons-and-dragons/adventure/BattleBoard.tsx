import type { ActionDef } from "@boardgames/core/games/dungeons-and-dragons/engine/effects";
import {
  footprint,
  type GridMap,
  key,
  type Point,
  reachable,
  terrainAt,
} from "@boardgames/core/games/dungeons-and-dragons/engine/grid";
import { SIZE_SQUARES, type Size } from "@boardgames/core/games/dungeons-and-dragons/engine/types";
import { spellById } from "@boardgames/core/games/dungeons-and-dragons/srd/index";
import type { OtherUnitView, RunView } from "@boardgames/core/protocol";
import { useMemo, useState } from "react";
import { Button } from "../../../components/ui";
import { cn } from "../../../lib/cn";
import { type BattleUi, sizeOf } from "./battle-ui";

const TERRAIN_FILL: Record<string, string> = {
  ".": "fill-surface-800",
  "#": "fill-surface-950",
  "~": "fill-emerald-950",
  w: "fill-sky-950",
  W: "fill-sky-900",
  D: "fill-amber-950",
  d: "fill-amber-900/60",
  o: "fill-surface-700",
  O: "fill-surface-600",
  T: "fill-emerald-900",
  "^": "fill-orange-950",
  " ": "fill-transparent",
};

const WOUND_RATIO: Record<string, number> = {
  unhurt: 1,
  hurt: 0.75,
  bloodied: 0.4,
  "near-death": 0.12,
  down: 0,
  dead: 0,
};

export function BattleBoard({ run, ui }: { run: RunView; ui: BattleUi }) {
  const battle = run.battle;
  const [hover, setHover] = useState<Point | null>(null);
  const map: GridMap | null = battle?.map ?? null;
  const hero = ui.hero;

  const occupants = useMemo(() => {
    const m = new Map<string, { id: string; side: "party" | "enemy" | "neutral" }>();
    for (const p of run.party)
      if (p.pos && !p.dead)
        for (const c of footprint(p.pos, sizeOf(p.def.size)))
          m.set(key(c), { id: p.id, side: "party" });
    for (const o of run.others)
      if (o.pos && o.wound !== "dead")
        for (const c of footprint(o.pos, sizeOf(o.size)))
          m.set(key(c), { id: o.id, side: o.side === "ally" ? "party" : o.side });
    return m;
  }, [run.party, run.others]);

  const reach = useMemo(() => {
    if (!map || !hero?.pos || !ui.myTurn || ui.mode.kind !== "move" || !battle)
      return new Map<string, { cost: number; path: Point[] }>();
    const blocked = new Set<string>();
    const passable = new Set<string>();
    for (const [k, v] of occupants) {
      if (v.id === hero.id) continue;
      (v.side === "party" ? passable : blocked).add(k);
    }
    return reachable(
      {
        map,
        size: sizeOf(hero.def.size),
        blocked,
        passable,
        canSwim: (hero.def.speed.swim ?? 0) > 0,
      },
      hero.pos,
      battle.turn.movement,
    );
  }, [map, hero, ui.myTurn, ui.mode.kind, battle, occupants]);

  if (!battle || !map) return null;
  const S = 40;
  const path = hover ? reach.get(key(hover))?.path : undefined;
  const current = battle.current;

  const clickCell = (p: Point) => {
    if (!ui.myTurn || !hero) return;
    const who = occupants.get(key(p));
    const m = ui.mode;
    if (m.kind === "move") {
      const r = reach.get(key(p));
      if (r && r.path.length > 1) ui.send({ type: "move", unit: hero.id, path: r.path });
      return;
    }
    if (m.kind === "attack" && who && who.side !== "party") {
      ui.send({
        type: "attack",
        unit: hero.id,
        actionId: m.actionId,
        target: who.id,
        ...(m.smite ? { smite: m.smite } : {}),
      });
      ui.setMode({ kind: "move" });
      return;
    }
    if (m.kind === "cast") {
      if (m.area)
        ui.send({
          type: "cast",
          unit: hero.id,
          spellId: m.spellId,
          slot: m.slot,
          targets: [],
          point: p,
          toward: p,
        });
      else if (who)
        ui.send({
          type: "cast",
          unit: hero.id,
          spellId: m.spellId,
          slot: m.slot,
          targets: [who.id],
        });
      else return;
      ui.setMode({ kind: "move" });
      return;
    }
    if (m.kind === "feature" && who && (m.ally ? who.side === "party" : who.side !== "party")) {
      ui.send({ type: "feature", unit: hero.id, feature: m.feature, target: who.id });
      ui.setMode({ kind: "move" });
      return;
    }
    if (m.kind === "help" && who && who.side === "party" && who.id !== hero.id) {
      ui.send({ type: "standard", unit: hero.id, action: "help", target: who.id });
      ui.setMode({ kind: "move" });
    }
  };

  const tokens: {
    id: string;
    pos: Point;
    size: Size;
    label: string;
    side: "party" | "ally" | "enemy" | "neutral";
    ratio: number;
    conds: string[];
    down: boolean;
  }[] = [
    ...run.party
      .filter((p) => p.pos && !p.dead)
      .map((p) => ({
        id: p.id,
        pos: p.pos as Point,
        size: sizeOf(p.def.size),
        label: p.def.name,
        side: "party" as const,
        ratio: Math.max(0, p.hp / p.def.maxHp),
        conds: p.conditions,
        down: p.hp <= 0,
      })),
    ...run.others
      .filter((o: OtherUnitView) => o.pos && o.wound !== "dead")
      .map((o) => ({
        id: o.id,
        pos: o.pos as Point,
        size: sizeOf(o.size),
        label: o.name,
        side: o.side,
        ratio: WOUND_RATIO[o.wound] ?? 1,
        conds: o.conditions,
        down: o.wound === "down",
      })),
  ];

  return (
    <div className="relative flex min-h-0 flex-1 items-center justify-center">
      <svg
        viewBox={`0 0 ${map.width * S} ${map.height * S}`}
        className="max-h-full max-w-full touch-manipulation select-none"
        aria-label="Battle map"
        onMouseLeave={() => setHover(null)}
      >
        {map.rows.map((row, y) =>
          [...row].map((_, x) => {
            const t = terrainAt(map, { x, y });
            const k = key({ x, y });
            const inReach = reach.has(k);
            const cls = cn(
              TERRAIN_FILL[t] ?? "fill-surface-800",
              "stroke-surface-950/60",
              inReach && "fill-amber-800/50",
            );
            const actionable = ui.myTurn && (inReach || (ui.mode.kind === "cast" && ui.mode.area));
            if (!actionable) {
              return (
                <rect
                  key={k}
                  x={x * S}
                  y={y * S}
                  width={S}
                  height={S}
                  className={cls}
                  strokeWidth={1}
                />
              );
            }
            return (
              // biome-ignore lint/a11y/useSemanticElements: an HTML <button> cannot hold SVG children; <g role="button" tabIndex> is the ARIA pattern for interactive SVG regions (as components/board/BoardSlot).
              <g
                key={k}
                role="button"
                tabIndex={0}
                aria-label={`Square ${x + 1}, ${y + 1}`}
                className="cursor-pointer outline-none focus-visible:opacity-80"
                onMouseEnter={() => setHover({ x, y })}
                onFocus={() => setHover({ x, y })}
                onClick={() => clickCell({ x, y })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    clickCell({ x, y });
                  }
                }}
              >
                <rect x={x * S} y={y * S} width={S} height={S} className={cls} strokeWidth={1} />
              </g>
            );
          }),
        )}
        {path && path.length > 1 && (
          <polyline
            points={path.map((p) => `${p.x * S + S / 2},${p.y * S + S / 2}`).join(" ")}
            className="fill-none stroke-amber-300"
            strokeWidth={3}
            strokeDasharray="6 4"
            pointerEvents="none"
          />
        )}
        {tokens.map((t) => {
          const n = SIZE_SQUARES[t.size];
          const cx = t.pos.x * S + (n * S) / 2;
          const cy = t.pos.y * S + (n * S) / 2;
          const r = (n * S) / 2 - 4;
          const circ = 2 * Math.PI * (r + 2);
          return (
            // biome-ignore lint/a11y/useSemanticElements: an HTML <button> cannot hold SVG children; <g role="button" tabIndex> is the ARIA pattern for interactive SVG regions (as components/board/BoardSlot).
            <g
              key={t.id}
              role="button"
              tabIndex={0}
              aria-label={t.label}
              onClick={() => clickCell(t.pos)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  clickCell(t.pos);
                }
              }}
              className="cursor-pointer outline-none"
              opacity={t.down ? 0.45 : 1}
            >
              <circle
                cx={cx}
                cy={cy}
                r={r}
                className={
                  t.side === "party"
                    ? "fill-amber-700 stroke-amber-200"
                    : t.side === "ally"
                      ? "fill-emerald-800 stroke-emerald-200"
                      : t.side === "enemy"
                        ? "fill-rose-900 stroke-rose-300"
                        : "fill-sky-900 stroke-sky-300"
                }
                strokeWidth={t.id === current ? 3 : 1.5}
              />
              <circle
                cx={cx}
                cy={cy}
                r={r + 2}
                className={
                  t.ratio > 0.5
                    ? "stroke-emerald-400"
                    : t.ratio > 0.15
                      ? "stroke-amber-400"
                      : "stroke-rose-400"
                }
                fill="none"
                strokeWidth={3}
                strokeDasharray={`${circ * t.ratio} ${circ}`}
                transform={`rotate(-90 ${cx} ${cy})`}
                pointerEvents="none"
              />
              <text
                x={cx}
                y={cy + 5}
                textAnchor="middle"
                className="fill-fg-strong text-sm font-bold"
                pointerEvents="none"
              >
                {t.label.slice(0, 2)}
              </text>
              {t.conds.length > 0 && (
                <text
                  x={cx}
                  y={cy + r - 2}
                  textAnchor="middle"
                  className="fill-amber-200 text-2xs"
                  pointerEvents="none"
                >
                  {t.conds
                    .slice(0, 2)
                    .map((c) => c.slice(0, 4))
                    .join(" ")}
                </text>
              )}
              <title>{`${t.label}${t.conds.length ? ` — ${t.conds.join(", ")}` : ""}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** The initiative ribbon above the board. */
export function InitiativeRibbon({ run }: { run: RunView }) {
  const b = run.battle;
  if (!b) return null;
  const name = (id: string) =>
    run.party.find((p) => p.id === id)?.def.name ?? run.others.find((o) => o.id === id)?.name ?? id;
  const isParty = (id: string) => run.party.some((p) => p.id === id);
  return (
    <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto pb-1">
      <span className="font-fantasy text-xs text-amber-200/80">Round {b.round}</span>
      {b.order.map((o) => (
        <span
          key={o.id}
          className={cn(
            "shrink-0 rounded-full border px-2 py-0.5 text-xs",
            o.id === b.current
              ? "border-amber-300 bg-amber-900/60 text-fg-strong"
              : "border-line text-fg-secondary",
            !isParty(o.id) && o.id !== b.current && "text-rose-200/80",
          )}
        >
          {name(o.id)} <span className="text-fg-muted">{o.initiative}</span>
        </span>
      ))}
    </div>
  );
}

function isAttack(a: ActionDef): boolean {
  return a.effects.some((e) => e.kind === "attack");
}

/** The hero's options this turn: attacks, spells, features, standard actions, End turn. */
export function ActionTray({ run, ui, busy }: { run: RunView; ui: BattleUi; busy: boolean }) {
  const b = run.battle;
  const hero = ui.hero;
  if (!b || !hero) return null;
  if (!ui.myTurn) {
    const who =
      run.party.find((p) => p.id === b.current)?.def.name ??
      run.others.find((o) => o.id === b.current)?.name ??
      "…";
    return (
      <p className="text-sm text-fg-muted">
        {hero.hp <= 0 ? `${hero.def.name} is down — the companions fight on.` : `${who} is acting…`}
      </p>
    );
  }
  const t = b.turn;
  const actionLeft = !t.actionUsed || t.extraActions > 0 || t.attacksLeft > 0 || t.multiattack;
  const d = hero.def;
  const attacks = d.actions.filter(isAttack);
  const features = new Set(d.features);
  const res = hero.resourcesLeft;
  const send = ui.send;
  const unit = hero.id;
  const spells = d.spellcasting ? [...d.spellcasting.cantrips, ...d.spellcasting.spells] : [];
  const lowestSlot = (lvl: number) => {
    for (let s = lvl; s <= 9; s++) if ((hero.slotsLeft[s - 1] ?? 0) > 0) return s;
    return null;
  };
  const chip = (on: boolean, label: string) => (
    <span
      className={cn(
        "rounded-full border px-2 py-0.5 text-2xs",
        on ? "border-amber-300/70 text-amber-100" : "border-line text-fg-disabled line-through",
      )}
    >
      {label}
    </span>
  );
  const smiteSlot = features.has("paladin-paladins-smite") && !t.bonusUsed ? lowestSlot(1) : null;
  return (
    <div className="flex w-full flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        {chip(actionLeft, t.attacksLeft > 0 ? `Attacks ×${t.attacksLeft}` : "Action")}
        {chip(!t.bonusUsed, "Bonus")}
        {chip(t.movement > 0, `Move ${t.movement} ft`)}
        <span className="ml-auto text-2xs text-fg-muted">
          {ui.mode.kind === "move"
            ? "Click a lit square to move"
            : `${"name" in ui.mode ? ui.mode.name : ""}: choose a target`}
        </span>
        {ui.mode.kind !== "move" && (
          <Button size="xs" variant="ghost" onClick={() => ui.setMode({ kind: "move" })}>
            Cancel
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {attacks.map((a) => (
          <Button
            key={a.id}
            size="sm"
            variant="tinted"
            tone="amber"
            disabled={busy || (a.cost === "bonus" ? t.bonusUsed : !actionLeft)}
            onClick={() => ui.setMode({ kind: "attack", actionId: a.id, name: a.name })}
          >
            {a.name}
          </Button>
        ))}
        {smiteSlot && attacks.length > 0 && (
          <Button
            size="sm"
            variant="ghost"
            tone="amber"
            disabled={busy || !actionLeft}
            onClick={() =>
              ui.setMode({
                kind: "attack",
                actionId: attacks[0]?.id ?? "",
                name: `${attacks[0]?.name} + Smite`,
                smite: smiteSlot,
              })
            }
          >
            Smite ({smiteSlot})
          </Button>
        )}
        {spells.map((id) => {
          const sp = spellById(id);
          if (!sp || sp.cost === "long" || sp.cost === "reaction") return null;
          const slot = sp.level === 0 ? 0 : lowestSlot(sp.level);
          const disabled =
            busy ||
            slot === null ||
            (sp.cost === "bonus" ? t.bonusUsed : !actionLeft || t.attacksLeft > 0);
          return (
            <Button
              key={id}
              size="sm"
              variant="ghost"
              tone="sky"
              disabled={disabled}
              title={sp.desc.slice(0, 300)}
              onClick={() =>
                ui.setMode({
                  kind: "cast",
                  spellId: id,
                  slot: slot ?? 0,
                  name: sp.name,
                  area: Boolean(sp.area),
                })
              }
            >
              {sp.name}
              {sp.level > 0 ? ` (${slot ?? "—"})` : ""}
            </Button>
          );
        })}
        {features.has("barbarian-rage") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || t.bonusUsed || !res.rage || hero.effects.includes("Rage")}
            onClick={() => send({ type: "feature", unit, feature: "rage" })}
          >
            Rage ({res.rage ?? 0})
          </Button>
        )}
        {features.has("barbarian-reckless-attack") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => send({ type: "feature", unit, feature: "reckless" })}
          >
            Reckless
          </Button>
        )}
        {features.has("fighter-second-wind") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || t.bonusUsed || !res["second-wind"]}
            onClick={() => send({ type: "feature", unit, feature: "second-wind" })}
          >
            Second Wind
          </Button>
        )}
        {features.has("fighter-action-surge") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || !res["action-surge"]}
            onClick={() => send({ type: "feature", unit, feature: "action-surge" })}
          >
            Action Surge
          </Button>
        )}
        {features.has("rogue-cunning-action") &&
          (["cunning-dash", "cunning-disengage", "cunning-hide"] as const).map((f) => (
            <Button
              key={f}
              size="sm"
              variant="ghost"
              disabled={busy || t.bonusUsed}
              onClick={() => send({ type: "feature", unit, feature: f })}
            >
              {f === "cunning-dash"
                ? "Dash (bonus)"
                : f === "cunning-disengage"
                  ? "Disengage (bonus)"
                  : "Hide (bonus)"}
            </Button>
          ))}
        {features.has("monk-martial-arts") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || t.bonusUsed}
            onClick={() =>
              ui.setMode({
                kind: "feature",
                feature: "martial-arts",
                name: "Martial Arts",
                ally: false,
              })
            }
          >
            Martial Arts
          </Button>
        )}
        {features.has("paladin-lay-on-hands") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || t.bonusUsed || !res["lay-on-hands"]}
            onClick={() =>
              ui.setMode({
                kind: "feature",
                feature: "lay-on-hands",
                name: "Lay on Hands",
                ally: true,
              })
            }
          >
            Lay on Hands
          </Button>
        )}
        {features.has("bard-bardic-inspiration") && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy || t.bonusUsed || !res["bardic-inspiration"]}
            onClick={() =>
              ui.setMode({
                kind: "feature",
                feature: "bardic-inspiration",
                name: "Inspire",
                ally: true,
              })
            }
          >
            Inspire
          </Button>
        )}
        {(["dash", "disengage", "dodge", "hide"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant="ghost"
            disabled={busy || !actionLeft || t.attacksLeft > 0}
            onClick={() => send({ type: "standard", unit, action: s })}
          >
            {s[0]?.toUpperCase()}
            {s.slice(1)}
          </Button>
        ))}
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || !actionLeft}
          onClick={() => ui.setMode({ kind: "help", name: "Help" })}
        >
          Help
        </Button>
        <Button
          size="sm"
          variant="solid"
          tone="amber"
          className="ml-auto"
          disabled={busy}
          onClick={() => send({ type: "end-turn", unit })}
        >
          End turn
        </Button>
      </div>
    </div>
  );
}
