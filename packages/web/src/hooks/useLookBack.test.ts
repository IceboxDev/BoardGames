import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ViewFrame } from "../lib/ws-client";
import { useLookBack } from "./useLookBack";

const frame = (sessionId: string | null, n: number): ViewFrame => ({ sessionId, view: { n } });

describe("useLookBack", () => {
  const setup = (frames: ViewFrame[]) =>
    renderHook(
      ({ id, frames: f }: { id: string | null; frames: readonly ViewFrame[] }) =>
        useLookBack(id, f),
      { initialProps: { id: "s1" as string | null, frames } },
    );

  it("keeps each distinct view of the session; an equal frame adds no step", () => {
    const { result } = setup([frame("s0", 9), frame("s1", 0), frame("s1", 0), frame("s1", 1)]);
    expect(result.current.nav.count).toBe(1);
    expect(result.current.nav.live).toBe(true);
  });

  it("two frames that arrive in one render are still two steps", () => {
    const { result, rerender } = setup([frame("s1", 0)]);
    rerender({ id: "s1", frames: [frame("s1", 0), frame("s1", 1), frame("s1", 2)] });
    expect(result.current.nav.count).toBe(2);
    act(() => result.current.nav.step(-1));
    expect(result.current.pastView).toEqual({ n: 1 });
  });

  it("steps back, stays put while the game goes on, and steps forward to live", () => {
    const frames = [frame("s1", 0), frame("s1", 1), frame("s1", 2)];
    const { result, rerender } = setup(frames);
    act(() => result.current.nav.step(-1));
    expect(result.current.lookingBack).toBe(true);
    rerender({ id: "s1", frames: [...frames, frame("s1", 3)] });
    expect(result.current.pastView).toEqual({ n: 1 });
    expect(result.current.nav.live).toBe(false);
    act(() => result.current.nav.go(99));
    expect(result.current.lookingBack).toBe(false);
    expect(result.current.pastView).toBeNull();
  });

  it("marks a position as unseen only once one arrives after stepping back", () => {
    const frames = [frame("s1", 0), frame("s1", 1), frame("s1", 2)];
    const { result, rerender } = setup(frames);
    act(() => result.current.nav.step(-1));
    act(() => result.current.nav.step(-1));
    expect(result.current.nav.unseen).toBe(false);
    act(() => result.current.nav.step(1));
    expect(result.current.nav.unseen).toBe(false);
    rerender({ id: "s1", frames: [...frames, frame("s1", 3)] });
    expect(result.current.nav.unseen).toBe(true);
    act(() => result.current.nav.go(99));
    expect(result.current.nav.unseen).toBe(false);
  });

  it("a new session starts live", () => {
    const frames = [frame("s1", 0), frame("s1", 1)];
    const { result, rerender } = setup(frames);
    act(() => result.current.nav.step(-1));
    rerender({ id: "s2", frames: [...frames, frame("s2", 0)] });
    expect(result.current.nav.count).toBe(0);
    expect(result.current.lookingBack).toBe(false);
    rerender({ id: null, frames: [] });
    expect(result.current.nav.count).toBe(0);
  });
});
