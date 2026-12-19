import type { LogEntry, PendingKind, RevealedPlay } from "@boardgames/core/games/7-wonders/types";
import { cardIdName, isLeaderCardId, leaderNameOf } from "@boardgames/core/games/7-wonders/types";
import type { LogAction, LogBlock, LogSpan } from "../../components/action-log";
import { AGE_LABEL, COLOR_HEX, colorOf } from "./card-utils";
import { FLEET_LABEL } from "./logic/expansions";

/** A Leader card's own colour on the log (they are white cards). */
const LEADER_HEX = "#d8cfb8";

type Names = readonly string[];

function label(playerIndex: number, myIndex: number, names: Names): string {
  if (playerIndex === myIndex) return "You";
  return names[playerIndex] ?? `P${playerIndex + 1}`;
}

function cardSpan(cardId: string): LogSpan {
  if (isLeaderCardId(cardId)) return { card: leaderNameOf(cardId), color: LEADER_HEX };
  return { card: cardIdName(cardId), color: COLOR_HEX[colorOf(cardId)] };
}

/** Armada's extras on a play: the Fleet it advanced, or a sale for a Yellow step. */
function fleetNote(play: RevealedPlay): string {
  return play.fleet ? `, +1 ${FLEET_LABEL[play.fleet]}` : "";
}

// Every line is in the past tense, so "You" and a city read the same:
// "You built Baths", "Rhodes built Baths".

const STAGE = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ"] as const;

function playAction(
  play: RevealedPlay,
  myIndex: number,
  names: Names,
  key: string | number,
  /** The wonder stage this play built (1-based), for wonder builds. */
  stage = 0,
  /** "from the discard" for Halikarnassos's free build. */
  fromDiscard = false,
): LogAction {
  const who = label(play.playerIndex, myIndex, names);
  if (play.action === "discard") {
    return {
      key,
      icon: "🗑️",
      spans: [
        play.sellFor === "yellow"
          ? `${who} sold a card for a Yellow Fleet step`
          : `${who} sold a card for 3🪙`,
      ],
      variant: "neutral",
    };
  }
  if (play.action === "recruit") {
    return {
      key,
      icon: "👑",
      spans: [`${who} recruited `, cardSpan(play.cardId)],
      variant: "special",
    };
  }
  if (play.action === "build-wonder") {
    // Siracusa names the stage it built; other boards build in order.
    const n = play.stage !== undefined ? play.stage + 1 : stage;
    return {
      key,
      icon: "🏗️",
      spans: [`${`${who} built wonder stage ${STAGE[n - 1] ?? ""}`.trimEnd()}${fleetNote(play)}`],
      variant: "special",
    };
  }
  const spans: LogSpan[] = [`${who} built `, cardSpan(play.cardId)];
  const p = play.payment;
  const paid =
    p?.kind === "resources"
      ? p.left + p.right + (p.farLeft ?? 0) + (p.farRight ?? 0) + (p.bank ?? 0)
      : 0;
  const note = fromDiscard
    ? "free, from the discard pile"
    : play.payment?.kind === "chain"
      ? "free, by chain"
      : play.payment?.kind === "free-build"
        ? "free, by the Statue of Zeus"
        : paid > 0
          ? // Neighbours only, as in the base game; the bank or a far city when it took a share.
            `paid ${paid}🪙 to ${p?.kind === "resources" && (p.bank || p.farLeft || p.farRight) ? "trade" : "neighbours"}`
          : null;
  if (note) spans.push({ text: ` (${note})`, italic: true });
  if (play.fleet) spans.push({ text: ` +1 ${FLEET_LABEL[play.fleet]}`, italic: true });
  return { key, icon: "🃏", spans, variant: "action" };
}

/** One city's two border battles at the end of an Age, as a sentence. */
export function warLine(who: string, tokens: readonly number[]): string {
  const won = tokens.filter((t) => t > 0).length;
  const lost = tokens.filter((t) => t < 0).length;
  const tied = tokens.length - won - lost;
  const sum = tokens.reduce((a, b) => a + b, 0);
  const parts = [
    won && (won === tokens.length ? "won both battles" : "won one battle"),
    lost &&
      (lost === tokens.length ? "lost both battles" : won ? "lost the other" : "lost one battle"),
    tied &&
      (tied === tokens.length ? "tied both battles" : won || lost ? "tied the other" : "tied one"),
  ].filter(Boolean);
  const vp = sum === 0 ? "no change" : `${sum > 0 ? "+" : "−"}${Math.abs(sum)} VP`;
  return `${who} ${parts.join(" and ")} · ${vp}`;
}

/** Pending choices whose outcome the log already tells in its own entry. */
const SILENT_PENDING: ReadonlySet<PendingKind> = new Set<PendingKind>([
  "advance-fleet",
  "advance-fleets",
  "island",
  "telesilla",
  "entomb",
]);

const PENDING_LABEL: Record<PendingKind, string> = {
  halikarnassos: "Mausoleum · build from the discard",
  "babylon-seventh": "Hanging Gardens · seventh card",
  "discard-build": "Build from the discard",
  "advance-fleet": "A free Fleet step",
  "advance-fleets": "Free Fleet steps",
  island: "An Island explored",
  telesilla: "Telesilla",
  entomb: "Abu Simbel",
  "recruit-extra": "One more Leader",
};

export function mapSevenWondersLog(
  log: LogEntry[],
  myIndex: number,
  names: Names = [],
): LogBlock[] {
  const blocks: LogBlock[] = [];
  // Wonder stages built so far, per seat — each build names its stage.
  const stages = new Map<number, number>();
  const nextStage = (seat: number) => {
    const n = (stages.get(seat) ?? 0) + 1;
    stages.set(seat, n);
    return n;
  };
  const act = (play: RevealedPlay, key: string, fromDiscard = false) =>
    playAction(
      play,
      myIndex,
      names,
      key,
      play.action === "build-wonder" ? nextStage(play.playerIndex) : 0,
      fromDiscard,
    );

  // A Fleet step or an Island joins the turn it happened in (same label), not a block of its own.
  const intoTurn = (key: number, label: string, actions: LogAction[]) => {
    const last = blocks[blocks.length - 1];
    if (last && last.label === label) last.actions.push(...actions);
    else blocks.push({ key, label, actions });
  };

  log.forEach((entry, i) => {
    switch (entry.type) {
      case "age-start":
        blocks.push({
          key: i,
          label: `${AGE_LABEL[entry.age]} begins`,
          actions: [],
        });
        break;

      case "reveal": {
        // Leaders: a Recruitment turn's plays are all Leaders.
        const recruitment =
          entry.plays.length > 0 && entry.plays.every((p) => isLeaderCardId(p.cardId));
        const label = recruitment
          ? `${AGE_LABEL[entry.age]} · Recruitment`
          : `${AGE_LABEL[entry.age]} · Turn ${entry.turn}`;
        const plays = entry.plays.map((play, j) => act(play, `${i}-${j}`));
        // Armada logs a turn's Fleet steps before its reveal: the plays go first in that block.
        const last = blocks[blocks.length - 1];
        if (last && last.label === label) last.actions.unshift(...plays);
        else blocks.push({ key: i, label, actions: plays });
        break;
      }

      case "pending": {
        const who = label(entry.playerIndex, myIndex, names);
        const fromDiscard = entry.kind === "halikarnassos" || entry.kind === "discard-build";
        // Choices whose result has its own line (a Fleet, an Island, a token) log nothing more.
        if (!entry.play && SILENT_PENDING.has(entry.kind)) break;
        const actions: LogAction[] = entry.play
          ? [act(entry.play, `${i}-p`, fromDiscard)]
          : [
              {
                key: `${i}-p`,
                icon: "⏭️",
                spans: [
                  fromDiscard
                    ? `${who} built nothing from the discard pile`
                    : entry.kind === "recruit-extra"
                      ? `${who} recruited no one more`
                      : `${who} played no seventh card`,
                ],
                variant: "neutral" as const,
              },
            ];
        blocks.push({ key: i, label: PENDING_LABEL[entry.kind], actions });
        break;
      }

      case "draft-done":
        blocks.push({ key: i, label: "Leaders drafted", actions: [] });
        break;

      case "coin-loss": {
        const actions = entry.losses
          .filter((l) => l.coins + l.debt > 0)
          .map((l) => ({
            key: `${i}-${l.playerIndex}`,
            icon: "💸",
            spans: [
              `${label(l.playerIndex, myIndex, names)} lost ${l.coins}🪙${l.debt > 0 ? ` and took ${l.debt} Debt` : ""}`,
            ],
            variant: "danger" as const,
          }));
        if (actions.length > 0) {
          blocks.push({
            key: i,
            label: `${AGE_LABEL[entry.age]} · Turn ${entry.turn} · Coin losses`,
            actions,
          });
        }
        break;
      }

      case "fleet":
        intoTurn(i, `${AGE_LABEL[entry.age]} · Turn ${entry.turn}`, [
          {
            key: `${i}-f`,
            icon: "⛵",
            spans: [
              `${label(entry.playerIndex, myIndex, names)} advanced the ${FLEET_LABEL[entry.fleet]} to space ${entry.to}`,
            ],
            variant: "action",
          },
        ]);
        break;

      case "island":
        intoTurn(i, `${AGE_LABEL[entry.age]} · Turn ${entry.turn}`, [
          {
            key: `${i}-i`,
            icon: "🏝️",
            spans: [
              `${label(entry.playerIndex, myIndex, names)} explored `,
              { card: entry.island, color: "#3aa39a" },
            ],
            variant: "special",
          },
        ]);
        break;

      case "naval":
        blocks.push({
          key: i,
          label: `End of ${AGE_LABEL[entry.age]} · Naval Conflict`,
          actions: entry.outcomes.map((o) => ({
            key: `${i}-${o.playerIndex}`,
            icon: "⚓",
            spans: [
              `${label(o.playerIndex, myIndex, names)} ${o.token > 0 ? `won a naval Victory · +${o.token} VP` : `took a naval Defeat · −${-o.token} VP`}`,
            ],
            variant: o.token > 0 ? ("success" as const) : ("danger" as const),
          })),
        });
        break;

      case "victory-lost":
        blocks.push({
          key: i,
          label: "Telesilla",
          actions: [
            {
              key: `${i}-v`,
              icon: "🏳️",
              spans: [
                `${label(entry.playerIndex, myIndex, names)} gave up a Victory token worth ${entry.value}`,
              ],
              variant: "danger",
            },
          ],
        });
        break;

      case "entomb":
        blocks.push({
          key: i,
          label: "Abu Simbel",
          actions: [
            {
              key: `${i}-e`,
              icon: "⚱️",
              spans: [
                `${label(entry.playerIndex, myIndex, names)} entombed `,
                { card: entry.leader, color: LEADER_HEX },
              ],
              variant: "special",
            },
          ],
        });
        break;

      case "military":
        blocks.push({
          key: i,
          label: `End of ${AGE_LABEL[entry.age]} · War`,
          actions: [
            ...(entry.diplomats ?? []).map((seat) => ({
              key: `${i}-d${seat}`,
              icon: "🕊️",
              spans: [`${label(seat, myIndex, names)} sat the war out with Diplomacy`],
              variant: "neutral" as const,
            })),
            ...(entry.boardings ?? []).map((b, k) => ({
              key: `${i}-b${k}`,
              icon: "🏴‍☠️",
              spans: [
                `${label(b.from, myIndex, names)} boarded ${label(b.to, myIndex, names)}: ${b.winner < 0 ? "a tie" : `${label(b.winner, myIndex, names)} won`}`,
              ],
              variant: "neutral" as const,
            })),
            ...entry.outcomes.map((o) => {
              const sum = o.tokens.reduce((a, b) => a + b, 0);
              return {
                key: `${i}-${o.playerIndex}`,
                icon: "⚔️",
                spans: [warLine(label(o.playerIndex, myIndex, names), o.tokens)],
                variant:
                  sum > 0
                    ? ("success" as const)
                    : sum < 0
                      ? ("danger" as const)
                      : ("neutral" as const),
              };
            }),
          ],
        });
        break;

      case "game-end":
        blocks.push({
          key: i,
          label: "Game over",
          actions: [
            {
              key: `${i}-w`,
              icon: "🏆",
              spans: [
                (entry.winners?.length ?? 1) > 1
                  ? `${(entry.winners ?? [])
                      .map((w) => label(w, myIndex, names))
                      .join(" and ")} shared the victory with ${entry.totals[entry.winner]} VP`
                  : `${label(entry.winner, myIndex, names)} won with ${entry.totals[entry.winner]} VP`,
              ],
              variant: "success",
            },
          ],
        });
        break;
    }
  });

  return blocks;
}
