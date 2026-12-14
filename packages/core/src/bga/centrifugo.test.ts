import { describe, expect, it } from "vitest";
import { connectFrame, isPing, parseFrames, pushOf, replyOf, subscribeFrame } from "./centrifugo";

// Frames in the shapes a real BGA socket used (2026-12-13), ids anonymised.
const matchStart = JSON.stringify({
  push: {
    channel: "/player/p10000001",
    pub: {
      data: {
        packet_type: "single",
        channel: "/player/p10000001",
        id: 15,
        data: [
          {
            time: "02:22",
            uid: "6b1df33b95f0b",
            type: "matchmakingGameStart",
            log: "",
            args: {
              table_id: 900000001,
              game_id: "1186",
              game_name: "connectfour",
              gameserver: "0",
            },
          },
        ],
      },
    },
  },
});

describe("BGA's Centrifugo frames", () => {
  it("builds the connect and subscribe frames the page sends", () => {
    expect(JSON.parse(connectFrame(1, { userId: "7", username: "Ann", credentials: "c" }))).toEqual(
      {
        connect: { data: { user_id: "7", username: "Ann", credentials: "c" }, name: "js" },
        id: 1,
      },
    );
    expect(JSON.parse(subscribeFrame(2, "/player/p7"))).toEqual({
      subscribe: { channel: "/player/p7" },
      id: 2,
    });
  });

  it("splits a message into frames and spots pings and replies", () => {
    const frames = parseFrames('{"id":2,"subscribe":{}}\n{"id":3,"subscribe":{}}\n\nnot json');
    expect(frames).toHaveLength(2);
    expect(replyOf(frames[0])?.id).toBe(2);
    expect(isPing(parseFrames("{}")[0])).toBe(true);
    expect(isPing(frames[0])).toBe(false);
  });

  it("reads a publication and its notifications", () => {
    const push = pushOf(parseFrames(matchStart)[0]);
    expect(push?.channel).toBe("/player/p10000001");
    expect(push?.notifs).toEqual([
      {
        type: "matchmakingGameStart",
        uid: "6b1df33b95f0b",
        args: { table_id: 900000001, game_id: "1186", game_name: "connectfour", gameserver: "0" },
      },
    ]);
    // A join (presence) frame is not a publication.
    expect(pushOf({ push: { channel: "/table/t1", join: { info: {} } } })).toBeNull();
  });
});
