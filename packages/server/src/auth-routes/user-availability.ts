import {
  type Availability,
  AvailabilityMapSchema,
  OkResponseSchema,
  PushAvailabilityBodySchema,
} from "@boardgames/core/protocol";
import { z } from "zod";
import { authedApp } from "../auth/index.ts";
import { getDb } from "../db.ts";
import { logActivity } from "../lib/activity-log.ts";
import {
  applyAvailabilityEdit,
  applyRsvpNoToAvailability,
  fetchRsvpNoDatesForUser,
  fetchRsvpYesDatesForUser,
  mergeRsvpYesIntoAvailability,
} from "../lib/availability-merge.ts";
import { parseRows } from "../lib/db-rows.ts";
import { errorResponse, zJsonBody } from "../lib/error-response.ts";

export const userAvailabilityRoutes = authedApp();

/** `SELECT date_key, status FROM user_availability_days WHERE user_id = ?`. */
const AvailabilityDayRowSchema = z.object({
  date_key: z.string(),
  status: z.enum(["can", "maybe"]),
});

userAvailabilityRoutes.get("/availability", async (c) => {
  const user = c.get("user");
  const [{ rows }, rsvpYesDates, rsvpNoDates] = await Promise.all([
    getDb().execute({
      sql: "SELECT date_key, status FROM user_availability_days WHERE user_id = ?",
      args: [user.id],
    }),
    fetchRsvpYesDatesForUser(getDb(), user.id),
    fetchRsvpNoDatesForUser(getDb(), user.id),
  ]);
  const stored: Record<string, Availability> = {};
  for (const row of parseRows(AvailabilityDayRowSchema, rows, "user_availability_days")) {
    stored[row.date_key] = row.status;
  }
  const withYes = mergeRsvpYesIntoAvailability(stored, rsvpYesDates);
  const merged = applyRsvpNoToAvailability(withYes, rsvpNoDates);
  return c.json(AvailabilityMapSchema.parse(merged));
});

userAvailabilityRoutes.put("/availability", zJsonBody(PushAvailabilityBodySchema), async (c) => {
  const user = c.get("user");
  const body = c.req.valid("json");
  const entries = Object.entries(body);
  if (entries.length > 200) {
    return errorResponse(c, 400, "too many entries", "TOO_MANY_ENTRIES");
  }

  // The stored days and the merged map the member was shown (GET above): the
  // body is that map edited, so only its differences from it are the
  // member's changes — see `applyAvailabilityEdit`.
  const [prevResult, rsvpYesDates, rsvpNoDates] = await Promise.all([
    getDb().execute({
      sql: "SELECT date_key, status FROM user_availability_days WHERE user_id = ?",
      args: [user.id],
    }),
    fetchRsvpYesDatesForUser(getDb(), user.id),
    fetchRsvpNoDatesForUser(getDb(), user.id),
  ]);
  const stored: Record<string, Availability> = {};
  for (const r of parseRows(AvailabilityDayRowSchema, prevResult.rows, "user_availability_days")) {
    stored[r.date_key] = r.status;
  }
  const shown = applyRsvpNoToAvailability(
    mergeRsvpYesIntoAvailability(stored, rsvpYesDates),
    rsvpNoDates,
  );
  const { next, added, changed, removed } = applyAvailabilityEdit(stored, shown, body);
  // Only changes are activity — a re-PUT of the same map (open calendar,
  // close calendar) writes and logs nothing.
  if (
    Object.keys(added).length === 0 &&
    Object.keys(changed).length === 0 &&
    removed.length === 0
  ) {
    return c.json(OkResponseSchema.parse({ ok: true }));
  }
  const nextEntries = Object.entries(next);

  // Dual-write during the `user_availability_days` EXPAND phase (migration
  // 0010): the legacy JSON blob is kept in sync as a rollback backstop while
  // the normalized table is the read source. Both commit atomically in one
  // batch, as a full replace of this user's rows with the edited marks.
  await getDb().batch(
    [
      {
        sql: `INSERT INTO user_availability (user_id, availability_json, updated_at)
              VALUES (?, ?, datetime('now'))
              ON CONFLICT(user_id) DO UPDATE SET
                availability_json = excluded.availability_json,
                updated_at = excluded.updated_at`,
        args: [user.id, JSON.stringify(next)],
      },
      { sql: "DELETE FROM user_availability_days WHERE user_id = ?", args: [user.id] },
      ...nextEntries.map(([dateKey, status]) => ({
        sql: `INSERT INTO user_availability_days (user_id, date_key, status, updated_at)
              VALUES (?, ?, ?, datetime('now'))`,
        args: [user.id, dateKey, status],
      })),
    ],
    "write",
  );
  logActivity(user.id, "availability", {
    ...(Object.keys(added).length > 0 ? { added } : {}),
    ...(Object.keys(changed).length > 0 ? { changed } : {}),
    ...(removed.length > 0 ? { removed } : {}),
  });

  return c.json(OkResponseSchema.parse({ ok: true }));
});
