// Names and pictures of the people in a D&D Multiplayer party (lobby seats, run members).

import { z } from "zod";
import { getDb } from "../../db.ts";
import { parseRows } from "../db-rows.ts";
import { avatarUrlFor } from "../player-avatars.ts";

const UserRowSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
});

export async function lookupUsers(
  ids: readonly string[],
): Promise<{ id: string; name: string | null; picture: string | null }[]> {
  if (ids.length === 0) return [];
  const r = await getDb().execute({
    sql: `SELECT id, name, image FROM "user" WHERE id IN (${ids.map(() => "?").join(", ")})`,
    args: [...ids],
  });
  return parseRows(UserRowSchema, r.rows, "user").map((u) => ({
    id: u.id,
    name: u.name,
    picture: avatarUrlFor(u.id, u.image),
  }));
}
