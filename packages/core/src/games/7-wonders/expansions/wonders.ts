import type { ExpansionWonderDef } from "./types";

/** The five expansion Wonders, Day (A) and Night (B) sides. */
export const EXPANSION_WONDERS: readonly ExpansionWonderDef[] = [
  {
    id: "roma",
    name: "Roma",
    expansion: "leaders",
    sides: {
      A: {
        initialResource: null,
        boardEffects: [{ kind: "free-leaders" }],
        stages: [
          {
            cost: { resources: { wood: 1, ore: 1, clay: 1 } },
            effects: [{ kind: "points", amount: 4 }],
          },
          {
            cost: { resources: { stone: 2, clay: 1, loom: 1 } },
            effects: [{ kind: "points", amount: 6 }],
          },
        ],
      },
      B: {
        initialResource: null,
        boardEffects: [{ kind: "leader-discount", self: 2, neighbors: 1 }],
        stages: [
          {
            cost: { resources: { wood: 1, clay: 1 } },
            effects: [
              { kind: "coins", amount: 5 },
              { kind: "draw-leaders", amount: 4 },
            ],
          },
          {
            cost: { resources: { stone: 1, clay: 1, glass: 1 } },
            effects: [{ kind: "recruit-extra-leader" }, { kind: "points", amount: 3 }],
          },
          {
            cost: { resources: { stone: 2, papyrus: 1 } },
            effects: [{ kind: "recruit-extra-leader" }, { kind: "points", amount: 3 }],
          },
        ],
      },
    },
  },
  {
    id: "abu-simbel",
    name: "Abu Simbel",
    expansion: "leaders",
    sides: {
      A: {
        initialResource: "papyrus",
        boardEffects: [],
        stages: [
          { cost: { resources: { stone: 1, clay: 1 } }, effects: [{ kind: "points", amount: 3 }] },
          { cost: { resources: { wood: 1, ore: 1 } }, effects: [{ kind: "points", amount: 5 }] },
          {
            cost: { resources: { stone: 2, glass: 1, loom: 1 } },
            effects: [{ kind: "entomb-leader" }],
          },
        ],
      },
      B: {
        initialResource: "papyrus",
        boardEffects: [],
        stages: [
          { cost: { resources: { clay: 2, loom: 1 } }, effects: [{ kind: "entomb-leader" }] },
          { cost: { resources: { wood: 2, glass: 1 } }, effects: [{ kind: "entomb-leader" }] },
        ],
      },
    },
  },
  {
    id: "petra",
    name: "Petra",
    expansion: "cities",
    sides: {
      A: {
        initialResource: "clay",
        boardEffects: [],
        stages: [
          { cost: { resources: { wood: 1, stone: 1 } }, effects: [{ kind: "points", amount: 3 }] },
          { cost: { coins: 5 }, effects: [{ kind: "points", amount: 7 }] },
          {
            cost: { resources: { stone: 2, wood: 1, papyrus: 1 } },
            effects: [{ kind: "points", amount: 7 }],
          },
        ],
      },
      B: {
        initialResource: "clay",
        boardEffects: [],
        stages: [
          {
            cost: { resources: { ore: 2, clay: 2 } },
            effects: [
              { kind: "others-lose-coins", amount: 2 },
              { kind: "points", amount: 3 },
            ],
          },
          { cost: { coins: 10 }, effects: [{ kind: "points", amount: 14 }] },
        ],
      },
    },
  },
  {
    id: "byzantium",
    name: "Byzantium",
    expansion: "cities",
    sides: {
      A: {
        initialResource: "stone",
        boardEffects: [],
        stages: [
          { cost: { resources: { ore: 1, clay: 1 } }, effects: [{ kind: "points", amount: 3 }] },
          {
            cost: { resources: { wood: 2, papyrus: 1 } },
            effects: [{ kind: "diplomacy" }, { kind: "points", amount: 4 }],
          },
          {
            cost: { resources: { clay: 2, glass: 1, loom: 1 } },
            effects: [{ kind: "points", amount: 7 }],
          },
        ],
      },
      B: {
        initialResource: "stone",
        boardEffects: [],
        stages: [
          {
            cost: { resources: { wood: 1, ore: 1, papyrus: 1 } },
            effects: [{ kind: "diplomacy" }, { kind: "points", amount: 4 }],
          },
          {
            cost: { resources: { ore: 2, glass: 1, loom: 1 } },
            effects: [{ kind: "diplomacy" }, { kind: "points", amount: 6 }],
          },
        ],
      },
    },
  },
  {
    id: "siracusa",
    name: "Siracusa",
    expansion: "armada",
    sides: {
      A: {
        initialResource: "glass",
        boardEffects: [],
        stages: [
          {
            cost: { resources: { stone: 2, ore: 1 } },
            effects: [
              { kind: "advance-fleet", fleet: "any" },
              { kind: "naval-strength", amount: 1 },
            ],
          },
          {
            cost: { resources: { ore: 2, loom: 1 } },
            effects: [
              { kind: "advance-fleet", fleet: "any" },
              { kind: "points", amount: 3 },
            ],
          },
          {
            cost: { resources: { wood: 2, papyrus: 1 } },
            effects: [
              { kind: "advance-fleet", fleet: "any" },
              { kind: "shields", amount: 1 },
            ],
          },
        ],
        anyOrder: true,
      },
      B: {
        initialResource: "glass",
        boardEffects: [],
        stages: [
          {
            cost: { resources: { ore: 1, clay: 1 } },
            effects: [{ kind: "coins", amount: 6 }, { kind: "pirates" }],
          },
          {
            cost: { resources: { ore: 2, wood: 1 } },
            effects: [{ kind: "advance-fleets", count: 2 }],
          },
          {
            cost: { resources: { wood: 2, papyrus: 1 } },
            effects: [
              { kind: "shields", amount: 1 },
              { kind: "naval-strength", amount: 1 },
            ],
          },
        ],
        anyOrder: true,
      },
    },
  },
];
