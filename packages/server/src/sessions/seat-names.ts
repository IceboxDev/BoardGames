// A solo player's name, for games whose bots talk to people by name
// (Blood on the Clocktower: without one the seat is "You", and the bots said
// "you" to the person and of them alike). Rooms already carry each person's
// name; a solo seat only has the account behind it.

import { z } from "zod";
import { getDb } from "../db.ts";
import { parseRows } from "../lib/db-rows.ts";
import type { SessionSeat } from "./manager.ts";

const NameRowSchema = z.object({ id: z.string(), name: z.string() });

/** The name a table calls someone by: the first word of their display name, kept short. */
export function tableName(displayName: string): string | null {
  const first = displayName.trim().split(/\s+/)[0] ?? "";
  return first.length > 0 ? first.slice(0, 24) : null;
}

/** `seats` with each unnamed person's table name from their account (guests stay unnamed). */
export async function withAccountNames(
  seats: readonly SessionSeat[],
): Promise<readonly SessionSeat[]> {
  const ids = [
    ...new Set(seats.flatMap((s) => (s.kind === "human" && !s.name && s.userId ? [s.userId] : []))),
  ];
  if (ids.length === 0) return seats;
  const { rows } = await getDb().execute({
    sql: `SELECT id, name FROM user WHERE id IN (${ids.map(() => "?").join(",")})`,
    args: ids,
  });
  const names = new Map(
    parseRows(NameRowSchema, rows, "user.id-name").flatMap((r) => {
      const name = tableName(r.name);
      return name ? [[r.id, name] as const] : [];
    }),
  );
  return seats.map((s) =>
    s.kind === "human" && !s.name && s.userId && names.has(s.userId)
      ? { ...s, name: names.get(s.userId) ?? null }
      : s,
  );
}
