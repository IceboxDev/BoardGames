import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import {
  CHESS_TRAINER_BODY_MAX,
  CHESS_TREE_BODY_MAX,
  chessTrainerBodyLimit,
} from "./body-limit.ts";

const app = new Hono();
app.use("/api/trainers/chess/*", chessTrainerBodyLimit);
app.put("/api/trainers/chess/repertoires/:id", async (c) =>
  c.json({ n: (await c.req.text()).length }),
);
app.post("/api/trainers/chess/games", async (c) => c.json({ n: (await c.req.text()).length }));

const send = (method: string, path: string, bytes: number) =>
  app.request(path, {
    method,
    body: "x".repeat(bytes),
    headers: { "content-type": "application/json", "content-length": String(bytes) },
  });

describe("chessTrainerBodyLimit", () => {
  it("saves a tree past the general cap", async () => {
    const res = await send("PUT", "/api/trainers/chess/repertoires/r1", CHESS_TRAINER_BODY_MAX + 1);
    expect(res.status).toBe(200);
  });

  it("refuses a tree past its own cap", async () => {
    const res = await send("PUT", "/api/trainers/chess/repertoires/r1", CHESS_TREE_BODY_MAX + 1);
    expect(res.status).toBe(413);
    expect(await res.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("keeps the general cap everywhere else", async () => {
    const res = await send("POST", "/api/trainers/chess/games", CHESS_TRAINER_BODY_MAX + 1);
    expect(res.status).toBe(413);
  });
});
