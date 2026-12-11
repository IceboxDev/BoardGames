import type { MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import { errorResponse } from "../error-response.ts";

const MB = 1024 * 1024;
/** Imported lichess games arrive in batches; everything else is small. */
export const CHESS_TRAINER_BODY_MAX = 8 * MB;
/**
 * An opening tree is saved whole: 7 MB for a 10,000-position tree, and it
 * grows with every farm result. Turso stores a 40 MB row without trouble.
 */
export const CHESS_TREE_BODY_MAX = 32 * MB;

const REPERTOIRES = "/api/trainers/chess/repertoires";

const general = bodyLimit({
  maxSize: CHESS_TRAINER_BODY_MAX,
  onError: (c) => errorResponse(c, 413, "Body too large", "PAYLOAD_TOO_LARGE"),
});
const tree = bodyLimit({
  maxSize: CHESS_TREE_BODY_MAX,
  onError: (c) => errorResponse(c, 413, "Opening tree too large to save", "PAYLOAD_TOO_LARGE"),
});

/** The chess trainer's body cap: a tree save gets its own, larger one. */
export const chessTrainerBodyLimit: MiddlewareHandler = (c, next) =>
  c.req.path.startsWith(REPERTOIRES) ? tree(c, next) : general(c, next);
