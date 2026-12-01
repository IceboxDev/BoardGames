import { BotcConfigSchema } from "@boardgames/core/games/blood-on-the-clocktower/manifest";
import { createOnlineGame } from "@boardgames/core/games/blood-on-the-clocktower/online/create";
import {
  type BotcView,
  type PlayerView,
  viewFor,
} from "@boardgames/core/games/blood-on-the-clocktower/online/view";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChatRail } from "./components/ChatRail";
import { type BotcOnlineApi, BotcOnlineContext } from "./context";
import { floorLabel, townFeed } from "./feed";

const game = createOnlineGame({
  names: ["Story", "Ann", "Ben", "Cid", "Dee", "Eve", "Fin"],
  config: BotcConfigSchema.parse({}),
  seed: 5,
});

/** Ann's view (seat 1), with a conversation in it. */
function annView(extra: Partial<PlayerView> = {}): PlayerView {
  const base = viewFor(game, 1);
  if (base.role !== "player") throw new Error("expected a player view");
  return {
    ...base,
    chat: [
      { id: 1, at: 100, from: 2, text: "Morning, all." },
      { id: 4, at: 400, from: 3, text: "Ann, what did you see?" },
    ],
    whispers: [
      { id: 2, at: 200, from: 2, to: 1, text: "I'm the Chef." },
      { id: 3, at: 300, from: 1, to: 2, text: "Good to know." },
    ],
    whisperTicker: [{ from: 4, to: 5, at: 250 }],
    ...extra,
  };
}

describe("the town feed", () => {
  it("is the square and the whispers in one stream, in the order they happened", () => {
    const feed = townFeed(annView());
    expect(feed.map((f) => f.kind)).toEqual(["say", "whisper", "whispered", "whisper", "say"]);
    const [, toAnn, , fromAnn] = feed;
    expect(toAnn).toMatchObject({ kind: "whisper", side: "to-you", from: 2 });
    expect(fromAnn).toMatchObject({ kind: "whisper", side: "from-you", to: 2 });
    // Someone else's whisper: who to whom, never what.
    expect(feed[2]).toEqual({ kind: "whispered", key: "t0:250", at: 250, from: 4, to: 5 });
  });

  it("the Storyteller reads every whisper inline", () => {
    const st = viewFor(game, 0);
    const view: BotcView = {
      ...st,
      whispers: [{ id: 9, at: 10, from: 3, to: 4, text: "psst" }],
    };
    expect(townFeed(view)).toEqual([
      { kind: "whisper", key: "w9", at: 10, from: 3, to: 4, text: "psst", side: "between" },
    ]);
  });
});

describe("the Hear button's words", () => {
  const names = ["Story", "Ada"];
  it("names who is next, says when they are still writing, and waits once asked", () => {
    expect(floorLabel({ speaker: 1, status: "ready", called: false }, names)).toEqual({
      label: "Hear Ada",
      disabled: false,
    });
    expect(floorLabel({ speaker: 1, status: "writing", called: false }, names)).toEqual({
      label: "Ada is typing…",
      disabled: false,
    });
    expect(floorLabel({ speaker: 1, status: "writing", called: true }, names).disabled).toBe(true);
  });
});

describe("the town rail", () => {
  function renderRail(view: BotcView) {
    const act = vi.fn();
    const api: BotcOnlineApi = { view, act, st: vi.fn(), error: null, endActions: [] };
    render(
      <BotcOnlineContext.Provider value={api}>
        <ChatRail />
      </BotcOnlineContext.Provider>,
    );
    return act;
  }

  it("shows a whisper to you inline, marked, and a whisper between others as one line", () => {
    renderRail(annView());
    expect(screen.getByText("I'm the Chef.")).toBeTruthy();
    expect(screen.getByText(/Ben whispered to you/)).toBeTruthy();
    expect(screen.getByText("Dee whispered to Eve")).toBeTruthy();
  });

  it("writes to the square, or whispers to whoever is picked in To", () => {
    const act = renderRail(annView());
    const input = () => screen.getByRole("textbox");
    fireEvent.change(input(), { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(act).toHaveBeenLastCalledWith({ kind: "chat", text: "Hello" });
    fireEvent.change(screen.getByLabelText("Say to"), { target: { value: "3" } });
    fireEvent.change(input(), { target: { value: "Between us" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(act).toHaveBeenLastCalledWith({ kind: "whisper", to: 3, text: "Between us" });
  });

  it("a player with a bot on the floor gets the Hear button; it asks for the next line", () => {
    const act = renderRail(annView({ floor: { speaker: 3, status: "ready", called: false } }));
    fireEvent.click(screen.getByRole("button", { name: "Hear Cid" }));
    expect(act).toHaveBeenCalledWith({ kind: "hear-next" });
  });
});
