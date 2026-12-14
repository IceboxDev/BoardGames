/**
 * The player's view of a run — the ONLY shape a run leaves the server in.
 * Party members are shown in full; everyone else as the party sees them
 * (name, size, a wounded band, visible conditions). DM-only data never
 * appears: unearned clues, flags, NPC secrets/goals, monster stat blocks,
 * the RNG state.
 */
import { adventureArtUrl, type RunView } from "../../../protocol/http/dnd-solo";
import { isDown, resourceLeft, slotsLeft, type Unit } from "../engine/creature";
import type { AdventurePack } from "../pack/schema";
import { controllerOf, heroesOf, LEVEL_XP, type RunState } from "./state";

export function woundOf(u: Unit): RunView["others"][number]["wound"] {
  if (u.st.dead) return "dead";
  if (u.st.hp <= 0) return "down";
  const f = u.st.hp / u.def.maxHp;
  if (f >= 1) return "unhurt";
  if (f > 0.5) return "hurt";
  if (f > 0.15) return "bloodied";
  return "near-death";
}

export interface ViewMeta {
  readonly id: string;
  /** The viewing member's hero (Multiplayer); the run's own hero otherwise. */
  readonly viewerUnit?: string | null;
  /** Display names of the members, by user id (Multiplayer). */
  readonly names?: Readonly<Record<string, string>>;
  readonly autosaves: RunView["autosaves"];
  readonly dmResting: string | null;
}

export function buildRunView(pack: AdventurePack, s: RunState, meta: ViewMeta): RunView {
  const loc = (id: string) => pack.locations.find((l) => l.id === id);
  const locView = (id: string): RunView["location"] => {
    const l = loc(id);
    return {
      id,
      name: l?.name ?? id,
      readAloud: s.visited.includes(id) ? (l?.readAloud ?? "") : "",
      scene: adventureArtUrl(l?.scene),
      exits: (l?.exits ?? [])
        .filter((x) => !x.hidden || s.found.includes(`exit:${id}:${x.to}`))
        .map((x) => ({ to: x.to, label: x.label, visited: s.visited.includes(x.to) })),
      visited: s.visited.includes(id),
    };
  };
  const party = s.party
    .map((id) => s.world.units[id])
    .filter((u): u is Unit => u !== undefined)
    .map((u) => {
      const level = u.def.level ?? 1;
      const xp = s.xp[u.def.id] ?? 0;
      return {
        id: u.def.id,
        def: u.def,
        hp: u.st.hp,
        tempHp: u.st.tempHp,
        conditions: [...new Set(u.st.conditions.map((c) => c.condition))],
        effects: u.st.effects.map((e) => e.name),
        concentration: u.st.concentration?.spellId ?? null,
        deathSaves: u.st.deathSaves,
        dead: u.st.dead,
        stable: u.st.stable,
        slotsLeft: Array.from({ length: 9 }, (_, i) => slotsLeft(u, i + 1)),
        resourcesLeft: Object.fromEntries(
          Object.keys(u.def.resources).map((r) => [r, resourceLeft(u, r)]),
        ),
        hitDiceLeft: Object.fromEntries(
          Object.entries(u.def.hitDice).map(([d, n]) => [d, n - (u.st.hitDiceUsed[d] ?? 0)]),
        ),
        pos: u.st.pos,
        control: u.control,
        xp,
        nextLevelXp: level >= 20 ? null : (LEVEL_XP[level] ?? null),
        levelUp: s.levelUps.includes(u.def.id),
        player: (() => {
          const uid = controllerOf(s, u.def.id);
          return uid ? (meta.names?.[uid] ?? null) : null;
        })(),
      };
    });
  const others = Object.values(s.world.units)
    .filter((u) => !s.party.includes(u.def.id) && (u.st.pos !== null || !isDown(u)))
    .filter((u) => s.world.battle !== null && u.st.pos !== null)
    .map((u) => ({
      id: u.def.id,
      name: u.def.name,
      side: (u.side === "enemy" ? "enemy" : u.side === "party" ? "ally" : "neutral") as
        | "enemy"
        | "ally"
        | "neutral",
      size: u.def.size,
      type: u.def.type,
      wound: woundOf(u),
      conditions: [...new Set(u.st.conditions.map((c) => c.condition))].filter(
        (c) => c !== "invisible",
      ),
      pos: u.st.hidden ? null : u.st.pos,
      srdId: u.def.source.kind === "srd-monster" ? u.def.source.id : null,
    }));
  const b = s.world.battle;
  const here = loc(s.location);
  const chapter = pack.chapters.find((c) => c.id === s.chapter) ?? pack.chapters[0];
  const ending = s.ending ? pack.endings.find((e) => e.id === s.ending) : null;
  return {
    id: meta.id,
    adventureTitle: pack.meta.title,
    status: s.status,
    seq: s.seq,
    options: s.options,
    hero: meta.viewerUnit ?? s.hero,
    heroes: heroesOf(s),
    party,
    others,
    battle: b
      ? {
          map: b.map,
          mapArt: adventureArtUrl(here?.mapArt),
          round: b.round,
          order: b.order.filter((o) => {
            const u = s.world.units[o.id];
            return u !== undefined && !u.st.dead && !(u.side !== "party" && u.st.hidden);
          }),
          current: b.turnState.unit,
          turn: {
            movement: b.turnState.movement,
            actionUsed: b.turnState.actionUsed,
            bonusUsed: b.turnState.bonusUsed,
            attacksLeft: b.turnState.attacksLeft,
            extraActions: b.turnState.extraActions,
            multiattack: b.turnState.multiattack !== null,
          },
          reactionUsed: b.reactionsUsed,
        }
      : null,
    chapter: { id: chapter?.id ?? "", title: chapter?.title ?? "", goal: chapter?.goal ?? "" },
    location: locView(s.location),
    atlas: s.visited.map(locView),
    npcs: s.npcsMet
      .map((id) => pack.npcs.find((n) => n.id === id))
      .filter((n) => n !== undefined)
      .map((n) => ({
        id: n.id,
        name: n.name,
        role: n.role,
        appearance: n.appearance,
        attitude: s.attitudes[n.id] ?? n.attitude,
        portrait: adventureArtUrl(n.portrait),
      })),
    clues: s.clues.map((id) => ({ id, text: pack.clues.find((c) => c.id === id)?.text ?? "" })),
    quests: pack.quests
      .filter((q) => s.quests[q.id]?.given)
      .map((q) => {
        const st = s.quests[q.id];
        return {
          id: q.id,
          title: q.title,
          summary: q.summary,
          stages: q.stages.map((x) => ({
            text: x.text,
            done: st?.stagesDone.includes(x.id) ?? false,
          })),
          done: st?.done ?? false,
        };
      }),
    inventory: s.inventory,
    cp: s.cp,
    time: s.time,
    ending: ending
      ? { id: ending.id, title: ending.title, epilogue: ending.epilogue, outcome: ending.outcome }
      : null,
    autosaves: meta.autosaves,
    dmResting: meta.dmResting,
  };
}
