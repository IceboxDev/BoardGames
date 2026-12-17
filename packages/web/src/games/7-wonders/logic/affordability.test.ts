import { describe, expect, it } from "vitest";
import {
  cardOptions,
  type InnerAction,
  priceLabel,
  priceOf,
  resolveBuild,
  sortPayments,
  wonderPayments,
} from "./affordability";

const r = (left: number, right: number) => ({ kind: "resources", left, right }) as const;

describe("affordability", () => {
  it("prices a card from its legal payments", () => {
    expect(priceOf([r(0, 0)], false)).toEqual({ kind: "free" });
    // A printed coin cost (Clay Pit: 1 coin) is never free, chains and Olympia aside.
    expect(priceOf([r(0, 0)], false, 1)).toEqual({ kind: "coins", coins: 1, bank: 1 });
    expect(priceOf([r(2, 0)], false, 1)).toEqual({ kind: "coins", coins: 3, bank: 1 });
    expect(priceOf([r(0, 0), { kind: "free-build" }], false, 1)).toEqual({ kind: "olympia" });
    expect(priceOf([r(2, 0), r(1, 2)], false)).toEqual({ kind: "coins", coins: 2 });
    expect(priceOf([r(2, 0), { kind: "chain" }], false)).toEqual({ kind: "chain" });
    expect(priceOf([{ kind: "free-build" }], false)).toEqual({ kind: "olympia" });
    // The Statue of Zeus's free build beats paying, and loses nothing.
    expect(priceOf([r(2, 0), { kind: "free-build" }], false)).toEqual({ kind: "olympia" });
    expect(priceOf([], true)).toEqual({ kind: "none", reason: "Already in your city" });
    expect(priceOf([], false).kind).toBe("none");
  });

  it("dedupes payments and puts free ways first", () => {
    expect(
      sortPayments([r(2, 1), r(0, 2), r(2, 1), { kind: "free-build" }, { kind: "chain" }]),
    ).toEqual([{ kind: "chain" }, { kind: "free-build" }, r(0, 2), r(2, 1)]);
  });

  it("collects what each hand card can do", () => {
    const actions: InnerAction[] = [
      { type: "play-card", cardId: "Altar@1", payment: r(0, 0) },
      { type: "build-wonder", cardId: "Altar@1", payment: r(1, 0) },
      { type: "build-wonder", cardId: "Altar@1", payment: r(1, 0), participate: true },
      { type: "discard", cardId: "Altar@1" },
      { type: "discard", cardId: "Baths@2" },
    ];
    const opts = cardOptions(["Altar@1", "Baths@2", "Theater@3"], actions, ["Theater@9"]);
    const altar = opts.get("Altar@1");
    expect(altar?.price).toEqual({ kind: "free" });
    expect(altar?.wonder).toEqual([r(1, 0)]);
    expect(altar?.canDiscard).toBe(true);
    expect(altar?.canParticipate).toBe(true);
    expect(opts.get("Baths@2")?.price.kind).toBe("none");
    expect(opts.get("Theater@3")?.price).toEqual({ kind: "none", reason: "Already in your city" });
  });

  it("labels prices short", () => {
    expect(priceLabel({ kind: "coins", coins: 3 })).toBe("3");
    expect(priceLabel({ kind: "chain" })).toBe("Chain");
  });

  it("reads the expansions' extras: a Fleet step, a Yellow sale, a Leader, Siracusa's stages", () => {
    const actions: InnerAction[] = [
      { type: "play-card", cardId: "Altar@1", payment: r(1, 0) },
      { type: "play-card", cardId: "Altar@1", payment: r(2, 1), fleet: "blue" },
      { type: "build-wonder", cardId: "Altar@1", payment: r(0, 0), stage: 0 },
      { type: "build-wonder", cardId: "Altar@1", payment: r(1, 0), stage: 2 },
      { type: "build-wonder", cardId: "Altar@1", payment: r(2, 0), stage: 2, fleet: "red" },
      { type: "discard", cardId: "Altar@1" },
      { type: "discard", cardId: "Altar@1", sellFor: "yellow" },
      { type: "recruit", cardId: "leader:Croesus", leader: "Croesus" },
    ];
    const opts = cardOptions(["Altar@1", "leader:Croesus"], actions, [], () => 1, 2);
    const altar = opts.get("Altar@1");
    expect(altar?.play).toEqual([r(1, 0)]);
    expect(altar?.fleet).toBe("blue");
    // Trade 3 + the step's printed coin.
    expect(altar?.fleetPrice).toEqual({ kind: "coins", coins: 4 });
    expect(altar?.wonderFleet).toBe("red");
    expect(altar?.stages).toEqual([0, 2]);
    expect(altar?.canSellYellow).toBe(true);
    expect(altar?.canDiscard).toBe(true);
    if (!altar) throw new Error("no options");
    expect(wonderPayments(altar, { fleet: false, stage: 2 })).toEqual([r(1, 0)]);
    expect(resolveBuild(altar, "play", r(2, 1), { fleet: true })).toMatchObject({ fleet: "blue" });
    expect(resolveBuild(altar, "wonder", r(2, 0), { fleet: true, stage: 2 })).toMatchObject({
      fleet: "red",
      stage: 2,
    });
    const croesus = opts.get("leader:Croesus");
    expect(croesus?.recruit).toBe(true);
    expect(croesus?.price).toEqual({ kind: "coins", coins: 1, bank: 1 });
  });
});
