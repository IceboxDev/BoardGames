// Admin inspection of the AI ledger (see `lib/ai/ledger.ts`): what the AI
// spent since the server started, and the calls in full — prompt, answer,
// tokens, billed cost — so a production game's surprising move can be read
// back. The newest calls come from memory; every call is also kept in the
// database (`lib/ai/call-store.ts`, 30 days), so a deploy no longer loses
// them. Codenames and BotC notes carry the ids of the calls behind each move.
//
//   GET /api/admin/ai-calls?feature=botc&game=3065800919&limit=1000
//   GET /api/admin/ai-calls/:id

import {
  AiCallDetailSchema,
  AiCallsQuerySchema,
  AiCallsResponseSchema,
} from "@boardgames/core/protocol";
import { adminApp } from "../auth/index.ts";
import {
  type AiCallRecord,
  aiCallStore,
  aiSpendTotals,
  findAiCall,
  recentAiCalls,
} from "../lib/ai/index.ts";
import { errorResponse, zQuery } from "../lib/error-response.ts";

export const adminAiCallRoutes = adminApp();

const summary = ({ system: _s, user: _u, output: _o, transport: _t, ...rest }: AiCallRecord) =>
  rest;

adminAiCallRoutes.get("/ai-calls", zQuery(AiCallsQuerySchema), async (c) => {
  const { feature, game, limit } = c.req.valid("query");
  const matches = (r: AiCallRecord) =>
    (feature === undefined || r.feature === feature) &&
    (game === undefined || String(r.meta?.game ?? "") === game);
  const memory = recentAiCalls().filter(matches);
  const stored = await (aiCallStore()?.list({ feature, game, limit }) ?? Promise.resolve([]));
  // Memory first (it has calls not yet written), then the database's, once each.
  const byId = new Map<string, AiCallRecord>();
  for (const r of [...memory, ...stored]) if (!byId.has(r.id)) byId.set(r.id, r);
  const calls = [...byId.values()]
    .sort((a, b) => (a.at === b.at ? b.id.localeCompare(a.id) : b.at.localeCompare(a.at)))
    .slice(0, limit)
    .map(summary);
  return c.json(AiCallsResponseSchema.parse({ totals: aiSpendTotals(), calls }));
});

adminAiCallRoutes.get("/ai-calls/:id", async (c) => {
  const id = c.req.param("id");
  const call = findAiCall(id) ?? (await aiCallStore()?.find(id));
  if (!call) return errorResponse(c, 404, "No such AI call", "NOT_FOUND");
  return c.json(AiCallDetailSchema.parse(call));
});
