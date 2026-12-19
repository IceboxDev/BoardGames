// A model's raw answer, held to the rules: a proposal must be one the
// engine lists, a choice one of the offered options, a line plain text.
// Anything else returns null and the stand-in plays. Free text is trimmed,
// never refused or censored: what a bot says is its own call.

import { MAX_LINE } from "../game-engine";
import type { AgentRequest, Answer, BotMind } from "./types";
import { BotMindSchema } from "./types";

export interface Clean {
  readonly answer: Answer;
  readonly mind: BotMind | null;
}

function record(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

/** "seat 4" / "Player 5" → the player's name; trimmed to one line of at most MAX_LINE. */
export function cleanLine(text: unknown, names: readonly string[]): string | null {
  if (typeof text !== "string") return null;
  let line = text.replace(/\s+/g, " ").trim();
  line = line.replace(/\b(?:seat|player)\s*#?(\d{1,2})\b/gi, (m, d: string) => {
    const i = Number(d);
    // "seat 4" is zero-based in the engine but people count from 1; the brief never shows numbers,
    // so a number here is the model's own — read it as a 1-based player number.
    return names[i - 1] ?? m;
  });
  if (!line) return null;
  if (line.length > MAX_LINE) {
    const cut = line.slice(0, MAX_LINE);
    const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
    line = end > 80 ? cut.slice(0, end + 1) : cut.trimEnd();
  }
  return line;
}

function mindOf(raw: Record<string, unknown>): BotMind | null {
  const notes = typeof raw.notes === "string" ? raw.notes.slice(0, 1500) : null;
  if (notes === null) return null;
  const parsed = BotMindSchema.safeParse({ notes });
  return parsed.success ? parsed.data : null;
}

/** The bot's earlier lines, so it never says the same thing twice. */
export function repeatsItself(line: string, earlier: readonly string[]): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  const n = norm(line);
  return earlier.some((e) => norm(e) === n);
}

export function sanitize(request: AgentRequest, raw: unknown): Clean | null {
  const r = record(raw);
  if (!r) return null;
  const mind = mindOf(r);
  const names = request.brief.table.map((s) => s.name);
  const mine = request.brief.talk
    .filter((t) => t.startsWith(`${request.brief.you.name}: `))
    .map((t) => t.slice(request.brief.you.name.length + 2));
  const ask = request.ask;
  switch (ask.kind) {
    case "propose": {
      if (!Array.isArray(r.team)) return null;
      const team = [
        ...new Set(r.team.map((x) => (typeof x === "string" ? names.indexOf(x) : -1))),
      ].sort((a, b) => a - b);
      if (team.some((s) => s < 0)) return null;
      const missionRaw = typeof r.mission === "number" ? r.mission - 1 : ask.missions[0]?.mission;
      const mission = ask.missions.find((m) => m.mission === missionRaw);
      if (!mission || team.length !== mission.size) return null;
      const pitch = cleanLine(r.pitch, names);
      return {
        answer: {
          kind: "action",
          action: { type: "propose", mission: mission.mission, team },
          ...(pitch && !repeatsItself(pitch, mine) ? { say: pitch } : {}),
        },
        mind,
      };
    }
    case "choose": {
      const option = ask.options.find((o) => o.id === r.choice);
      if (!option) return null;
      const say = cleanLine(r.say, names);
      return {
        answer: {
          kind: "action",
          action: option.action,
          ...(say && !repeatsItself(say, mine) ? { say } : {}),
        },
        mind,
      };
    }
    case "floor": {
      if (!("line" in r)) return null;
      if (r.line === null || r.line === undefined || r.line === "") {
        return { answer: { kind: "line", text: null }, mind };
      }
      const line = cleanLine(r.line, names);
      if (!line) return null;
      return { answer: { kind: "line", text: repeatsItself(line, mine) ? null : line }, mind };
    }
  }
}
