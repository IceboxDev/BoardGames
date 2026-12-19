import {
  type ResistanceConfig,
  resistanceManifest,
} from "@boardgames/core/games/the-resistance/manifest";
import {
  type Modules,
  type Sides,
  VariantsSchema,
} from "@boardgames/core/games/the-resistance/record";
import { setupProblems } from "@boardgames/core/games/the-resistance/setup";
import { configOrDefaults } from "@boardgames/core/machines/manifest";
import { optionChoice, type SetupOption } from "../../../components/setup";
import { Chip } from "../../../components/ui";

// The table's options, defined once as fields: the Singleplayer setup lays
// them out on its panel, the room lobby renders the same fields. The server
// parses the host's value with the manifest's schema (and refuses a line-up
// that can't be dealt) on Start.

export function readConfig(value: unknown): ResistanceConfig {
  return configOrDefaults(resistanceManifest, value);
}

type ModuleId = keyof Modules;

const MODULES: { id: ModuleId; label: string; hint: string; on: Modules[ModuleId] }[] = [
  {
    id: "assassin",
    label: "Assassin",
    hint: "The Commander knows the spies; the Assassin may steal a win by naming them.",
    on: { bodyGuard: false, deepCover: false, blindSpy: false, falseCommander: false },
  },
  {
    id: "trapper",
    label: "Trapper",
    hint: "Teams one bigger; the leader sets one card aside.",
    on: true,
  },
  {
    id: "defector",
    label: "Defector",
    hint: "Two Defectors may swap sides from round 3.",
    on: { know: false },
  },
  {
    id: "rogue",
    label: "Rogue Agent",
    hint: "A Rogue can win alone with a well-timed Rogue Success.",
    on: { sides: "both" },
  },
  {
    id: "sergeant",
    label: "Sergeant",
    hint: "A team member may turn another member's card over.",
    on: true,
  },
  {
    id: "inquisitor",
    label: "Inquisitor",
    hint: "After missions 2–4 the holder looks at a loyalty.",
    on: true,
  },
  {
    id: "reverser",
    label: "Reverser",
    hint: "One Reverse card flips a mission.",
    on: { sides: "both", spyHidden: false },
  },
  {
    id: "hunter",
    label: "Hunter",
    hint: "Chiefs and Hunters: name the other side's Chief to win.",
    on: { dummyAgent: false, coordinator: false, deepAgent: false, pretender: false, blame: false },
  },
];

const SIDES: { value: Sides; label: string }[] = [
  { value: "both", label: "Both" },
  { value: "resistance", label: "Resistance" },
  { value: "spy", label: "Spy" },
];

function isOn(modules: Modules, id: ModuleId): boolean {
  const v = modules[id];
  return v !== null && v !== false;
}

/** The first reason `cfg` can't be dealt at `players`, or null. */
export function tableProblem(cfg: ResistanceConfig, players: number): string | null {
  return setupProblems(players, VariantsSchema.parse(cfg))[0] ?? null;
}

/** The table's options as fields. `players` disables what that table size can't deal. */
export function resistanceOptionFields(
  cfg: ResistanceConfig,
  set: (patch: Partial<ResistanceConfig>) => void,
  players: number,
  isHost = true,
): SetupOption[] {
  const locked = !isHost;
  const m = cfg.modules;
  const setModules = (patch: Partial<Modules>) => set({ modules: { ...m, ...patch } });
  const fits = (patch: Partial<Modules>) =>
    tableProblem({ ...cfg, modules: { ...m, ...patch } }, players) === null;
  const onModules = MODULES.filter((x) => isOn(m, x.id));

  const characterChips: {
    key: string;
    label: string;
    pressed: boolean;
    toggle: () => void;
    ok: boolean;
  }[] = [];
  if (m.assassin) {
    const a = m.assassin;
    for (const [k, label] of [
      ["bodyGuard", "Body Guard"],
      ["deepCover", "Deep Cover"],
      ["blindSpy", "Blind Spy"],
      ["falseCommander", "False Commander"],
    ] as const) {
      const next = { assassin: { ...a, [k]: !a[k] } };
      characterChips.push({
        key: k,
        label,
        pressed: a[k],
        toggle: () => setModules(next),
        ok: a[k] || fits(next),
      });
    }
  }
  if (m.defector) {
    const next = { defector: { know: !m.defector.know } };
    characterChips.push({
      key: "know",
      label: "Defectors know each other",
      pressed: m.defector.know,
      toggle: () => setModules(next),
      ok: true,
    });
  }
  if (m.reverser) {
    const next = { reverser: { ...m.reverser, spyHidden: !m.reverser.spyHidden } };
    characterChips.push({
      key: "spyHidden",
      label: "Spy Reverser hidden",
      pressed: m.reverser.spyHidden,
      toggle: () => setModules(next),
      ok: true,
    });
  }
  if (m.hunter) {
    const h = m.hunter;
    for (const [k, label] of [
      ["dummyAgent", "Dummy Agent"],
      ["coordinator", "Coordinator"],
      ["deepAgent", "Deep Agent"],
      ["pretender", "Pretender"],
      ["blame", "Blame"],
    ] as const) {
      const next = { hunter: { ...h, [k]: !h[k] } };
      characterChips.push({
        key: k,
        label,
        pressed: h[k],
        toggle: () => setModules(next),
        ok: h[k] || fits(next),
      });
    }
  }
  const sideChoices = [
    m.rogue ? { id: "rogue" as const, label: "Rogue", value: m.rogue.sides } : null,
    m.reverser ? { id: "reverser" as const, label: "Reverser", value: m.reverser.sides } : null,
  ].filter((x) => x !== null);

  return [
    {
      id: "rules",
      label: "Rules",
      summary:
        [
          cfg.targeting && "Targeting",
          cfg.blindSpies && "Blind Spies",
          cfg.plotCards && "Plot cards",
        ]
          .filter(Boolean)
          .join(" · ") || "Standard",
      span: "s",
      about:
        "Targeting lets the leader pick the mission; Blind Spies skips the spy reveal; The Plot Thickens deals plot cards.",
      control: (
        <div className="flex flex-wrap gap-1.5">
          <Chip
            size="sm"
            pressed={cfg.targeting}
            disabled={locked}
            onClick={() => set({ targeting: !cfg.targeting })}
            title="The leader picks which mission to attempt; mission 5 opens after two successes."
          >
            Targeting
          </Chip>
          <Chip
            size="sm"
            pressed={cfg.blindSpies}
            disabled={locked}
            onClick={() => set({ blindSpies: !cfg.blindSpies })}
            title="No spy reveal: spies don't know each other."
          >
            Blind Spies
          </Chip>
          <Chip
            size="sm"
            pressed={cfg.plotCards}
            disabled={locked}
            onClick={() => set({ plotCards: !cfg.plotCards })}
            title="Each round's first leader deals plot cards to others."
          >
            Plot
          </Chip>
        </div>
      ),
    },
    {
      id: "modules",
      label: "Modules",
      summary: onModules.map((x) => x.label).join(" · ") || "None",
      span: "l",
      about:
        "Special characters and rules from the consolidated rulebook. A module the table size can't deal with the others is greyed out.",
      control: (
        <div className="flex flex-wrap gap-1.5">
          {MODULES.map((x) => {
            const on = isOn(m, x.id);
            const patch = {
              [x.id]: on
                ? x.id === "trapper" || x.id === "sergeant" || x.id === "inquisitor"
                  ? false
                  : null
                : x.on,
            } as Partial<Modules>;
            return (
              <Chip
                key={x.id}
                size="sm"
                pressed={on}
                disabled={locked || (!on && !fits(patch))}
                onClick={() => setModules(patch)}
                title={x.hint}
              >
                {x.label}
              </Chip>
            );
          })}
        </div>
      ),
    },
    {
      id: "characters",
      label: "Characters",
      summary:
        [
          ...characterChips.filter((c) => c.pressed).map((c) => c.label),
          ...sideChoices.map((s) => `${s.label}: ${s.value}`),
        ].join(" · ") ||
        (characterChips.length + sideChoices.length > 0 ? "Base set" : "No module options"),
      span: "l",
      about: "The optional characters and rules of the modules you picked.",
      control:
        characterChips.length + sideChoices.length === 0 ? (
          <span className="text-xs text-fg-muted">
            Pick Assassin, Defector, Rogue, Reverser or Hunter for more.
          </span>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {characterChips.map((c) => (
              <Chip
                key={c.key}
                size="sm"
                pressed={c.pressed}
                disabled={locked || !c.ok}
                onClick={c.toggle}
              >
                {c.label}
              </Chip>
            ))}
            {sideChoices.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1 text-xs text-fg-secondary">
                {s.label}:
                {SIDES.map((side) => {
                  const patch =
                    s.id === "rogue"
                      ? { rogue: { sides: side.value } }
                      : m.reverser
                        ? { reverser: { ...m.reverser, sides: side.value } }
                        : {};
                  return (
                    <Chip
                      key={side.value}
                      size="xs"
                      pressed={s.value === side.value}
                      disabled={locked || (s.value !== side.value && !fits(patch))}
                      onClick={() => setModules(patch)}
                    >
                      {side.label}
                    </Chip>
                  );
                })}
              </span>
            ))}
          </div>
        ),
    },
    {
      id: "coach",
      label: "Coach",
      summary: cfg.liveSolver ? "On" : "Off",
      span: "s",
      about: "The Solver beside the table: spy odds and proofs from your own seat while you play.",
      choice: optionChoice(
        cfg.liveSolver ? "on" : "off",
        [
          { value: "on", label: "On" },
          { value: "off", label: "Off" },
        ],
        (v) => set({ liveSolver: v === "on" }),
        locked,
      ),
    },
    {
      id: "language",
      label: "Bots speak",
      summary: cfg.language === "de" ? "Deutsch" : "English",
      span: "s",
      about: "The language the operatives talk in. The screens and character names stay English.",
      choice: optionChoice(
        cfg.language,
        [
          { value: "en", label: "English" },
          { value: "de", label: "Deutsch" },
        ],
        (language) => set({ language }),
        locked,
      ),
    },
  ];
}
