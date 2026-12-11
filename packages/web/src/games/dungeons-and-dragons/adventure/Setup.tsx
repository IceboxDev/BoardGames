import { QUICK_CLASSES } from "@boardgames/core/games/dungeons-and-dragons/run/quick-hero";
import {
  type AdventureSummary,
  type DndCharacter,
  displayCharacterName,
  ListCampaignsResponseSchema,
  ListCharactersResponseSchema,
  ListPartiesResponseSchema,
  type NewPartyMember,
  type RunSummary,
} from "@boardgames/core/protocol";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import {
  optionChoice,
  SetupBriefing,
  SetupChoiceCards,
  SetupFooter,
  SetupOptions,
  SetupSection,
} from "../../../components/setup";
import { Button, EmptyState, ErrorAlert, Input, LoadingState } from "../../../components/ui";
import { apiFetch } from "../../../lib/api-fetch";
import { useAdventures, useCreateRun, useRuns } from "./api";

const SPECIES = [
  "human",
  "elf",
  "dwarf",
  "halfling",
  "gnome",
  "dragonborn",
  "orc",
  "tiefling",
  "goliath",
];
const BACKGROUNDS = ["soldier", "acolyte", "criminal", "sage"];
const cap = (s: string) => s.replace(/-/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());

/** Every ready character sheet across the member's DM-tool campaigns. */
function useTableCharacters() {
  return useQuery({
    queryKey: ["dnd-solo", "table-characters"],
    queryFn: async ({ signal }) => {
      const { campaigns } = await apiFetch("/api/dnd/campaigns", {
        response: ListCampaignsResponseSchema,
        signal,
      });
      const out: DndCharacter[] = [];
      for (const c of campaigns) {
        const { parties } = await apiFetch(`/api/dnd/campaigns/${c.id}/parties`, {
          response: ListPartiesResponseSchema,
          signal,
        });
        for (const p of parties) {
          const { characters } = await apiFetch(`/api/dnd/parties/${p.id}/characters`, {
            response: ListCharactersResponseSchema,
            signal,
          });
          out.push(...characters.filter((ch) => ch.status === "ready" && ch.sheet));
        }
      }
      return out;
    },
    staleTime: 60_000,
  });
}

type HeroPick = { kind: "premade"; id: string } | { kind: "sheet"; id: string } | { kind: "quick" };

export function AdventureSetup({
  onStarted,
  onContinue,
}: {
  onStarted: (runId: string) => void;
  onContinue: (runId: string) => void;
}) {
  const adventures = useAdventures();
  const runs = useRuns();
  const table = useTableCharacters();
  const create = useCreateRun();
  const list = adventures.data?.adventures ?? [];
  const [packId, setPackId] = useState<string | null>(null);
  const adv: AdventureSummary | undefined = list.find((a) => a.id === packId) ?? list[0];
  const [hero, setHero] = useState<HeroPick>({ kind: "quick" });
  const [quick, setQuick] = useState({
    name: "",
    speciesId: "human",
    classId: "fighter",
    backgroundId: "soldier",
  });
  const [companions, setCompanions] = useState<string[] | null>(null);
  const [difficulty, setDifficulty] = useState<"story" | "standard" | "deadly">("standard");
  const [narration, setNarration] = useState<"brief" | "standard" | "rich">("standard");
  const [language, setLanguage] = useState<"en" | "de">("en");

  const premades = adv?.premades ?? [];
  const companionPool = useMemo(
    () => [
      ...premades
        .filter((p) => !(hero.kind === "premade" && hero.id === p.id))
        .map((p) => ({
          id: `premade:${p.id}`,
          label: p.name,
          meta: `${cap(p.classId)} · ${p.role}`,
        })),
      ...(table.data ?? [])
        .filter((c) => !(hero.kind === "sheet" && hero.id === c.id))
        .map((c) => ({
          id: `sheet:${c.id}`,
          label: displayCharacterName(c.sheet, c.sourceFilename),
          meta: c.sheet?.class ?? "",
        })),
    ],
    [premades, table.data, hero],
  );
  const chosen =
    companions ??
    companionPool
      .filter((c) => c.id.startsWith("premade:"))
      .slice(0, 2)
      .map((c) => c.id);

  if (adventures.isPending) return <LoadingState label="Opening the shelf…" />;
  if (adventures.error) return <ErrorAlert message="Couldn't load the adventures." />;
  if (!adv)
    return (
      <EmptyState
        title="No adventures yet"
        description="An adventure appears here once it has been compiled and published from the DM tool's campaigns."
      />
    );

  const start = () => {
    const heroMember: NewPartyMember =
      hero.kind === "premade"
        ? { kind: "premade", premadeId: hero.id, control: "player" }
        : hero.kind === "sheet"
          ? { kind: "sheet", characterId: hero.id, control: "player" }
          : quickMember(quick);
    const party: NewPartyMember[] = [
      heroMember,
      ...chosen
        .slice(0, 3)
        .map(
          (id): NewPartyMember =>
            id.startsWith("premade:")
              ? { kind: "premade", premadeId: id.slice(8), control: "companion" }
              : { kind: "sheet", characterId: id.slice(6), control: "companion" },
        ),
    ];
    create.mutate(
      { packId: adv.id, party, options: { difficulty, narration, language } },
      { onSuccess: ({ runId }) => onStarted(runId) },
    );
  };

  const active = (runs.data?.runs ?? []).filter((r) => r.status === "active");
  const heroChoices = [
    {
      id: "quick",
      label: "Your own hero",
      description: "Pick a name, species and class.",
      meta: "Quick hero",
    },
    ...premades.map((p) => ({
      id: `premade:${p.id}`,
      label: p.name,
      description: p.persona,
      meta: `${cap(p.speciesId)} ${cap(p.classId)}`,
    })),
    ...(table.data ?? []).map((c) => ({
      id: `sheet:${c.id}`,
      label: displayCharacterName(c.sheet, c.sourceFilename),
      description: c.sheet?.class ?? "",
      meta: "Your table",
    })),
  ];
  const heroValue = hero.kind === "quick" ? "quick" : `${hero.kind}:${hero.id}`;

  return (
    <SetupBriefing
      title={adv.title}
      eyebrow={`Solo adventure · levels ${adv.levelRange.min}–${adv.levelRange.max} · an AI Dungeon Master`}
      blurb={adv.tagline}
      art={adv.art}
      footer={
        <SetupFooter
          onStart={start}
          disabled={create.isPending || (hero.kind === "quick" && quick.name.trim() === "")}
          startLabel={create.isPending ? "The DM sets the scene…" : "Begin the adventure"}
        />
      }
    >
      {active.length > 0 && (
        <SetupSection label="Continue">
          <div className="flex flex-wrap gap-2">
            {active.slice(0, 4).map((r: RunSummary) => (
              <Button key={r.id} variant="tinted" tone="amber" onClick={() => onContinue(r.id)}>
                {r.heroName} · {r.adventureTitle} · {r.locationName}
              </Button>
            ))}
          </div>
        </SetupSection>
      )}
      {list.length > 1 && (
        <SetupSection label="Adventure">
          <SetupChoiceCards
            label="Adventure"
            choices={list.map((a) => ({
              id: a.id,
              label: a.title,
              description: a.tagline,
              meta: `Levels ${a.levelRange.min}–${a.levelRange.max}`,
            }))}
            value={adv.id}
            onChange={setPackId}
          />
        </SetupSection>
      )}
      <SetupSection label="Your hero">
        <SetupChoiceCards
          label="Your hero"
          choices={heroChoices.slice(0, 6)}
          value={heroValue}
          onChange={(id) => {
            setCompanions(null);
            setHero(
              id === "quick"
                ? { kind: "quick" }
                : id.startsWith("premade:")
                  ? { kind: "premade", id: id.slice(8) }
                  : { kind: "sheet", id: id.slice(6) },
            );
          }}
        />
      </SetupSection>
      <SetupSection label="Party and table">
        <SetupOptions
          options={[
            ...(hero.kind === "quick"
              ? [
                  {
                    id: "name",
                    label: "Name",
                    span: "m" as const,
                    summary: quick.name || "—",
                    about: "What the DM and the companions call your hero.",
                    control: (
                      <Input
                        value={quick.name}
                        maxLength={40}
                        placeholder="Wren of the Hollow"
                        onChange={(e) => setQuick({ ...quick, name: e.target.value })}
                      />
                    ),
                  },
                  {
                    id: "class",
                    label: "Class",
                    span: "s" as const,
                    summary: cap(quick.classId),
                    about: "Your hero's class: how they fight and which abilities they have.",
                    choice: optionChoice(
                      quick.classId,
                      QUICK_CLASSES.map((c) => ({ value: c, label: cap(c) })),
                      (classId) => setQuick({ ...quick, classId }),
                    ),
                  },
                  {
                    id: "species",
                    label: "Species",
                    span: "s" as const,
                    summary: cap(quick.speciesId),
                    about: "Your hero's species, which brings its own traits.",
                    choice: optionChoice(
                      quick.speciesId,
                      SPECIES.map((sp) => ({ value: sp, label: cap(sp) })),
                      (speciesId) => setQuick({ ...quick, speciesId }),
                    ),
                  },
                  {
                    id: "background",
                    label: "Background",
                    span: "s" as const,
                    summary: cap(quick.backgroundId),
                    about:
                      "What your hero did before the adventure, which sets some of their skills.",
                    choice: optionChoice(
                      quick.backgroundId,
                      BACKGROUNDS.map((b) => ({ value: b, label: cap(b) })),
                      (backgroundId) => setQuick({ ...quick, backgroundId }),
                    ),
                  },
                ]
              : []),
            {
              id: "companions",
              label: "Companions",
              span: "full" as const,
              summary:
                chosen.length === 0
                  ? "Alone"
                  : `${chosen.length} companion${chosen.length > 1 ? "s" : ""}`,
              about:
                "Up to three heroes who travel with yours; in battle they take their own turns.",
              control: (
                <div className="flex flex-wrap gap-1.5">
                  {companionPool.map((c) => {
                    const on = chosen.includes(c.id);
                    return (
                      <Button
                        key={c.id}
                        size="sm"
                        variant={on ? "tinted" : "ghost"}
                        tone="amber"
                        disabled={!on && chosen.length >= 3}
                        onClick={() =>
                          setCompanions(on ? chosen.filter((x) => x !== c.id) : [...chosen, c.id])
                        }
                      >
                        {c.label} <span className="text-fg-muted">· {c.meta}</span>
                      </Button>
                    );
                  })}
                </div>
              ),
            },
            {
              id: "difficulty",
              label: "Difficulty",
              span: "m" as const,
              summary: cap(difficulty),
              note:
                difficulty === "story"
                  ? "Nobody dies; the fallen get back up."
                  : difficulty === "deadly"
                    ? "Tougher foes; death is final."
                    : "The rules as written.",
              about: "How hard the fights are and whether a fallen hero can die for good.",
              choice: optionChoice(
                difficulty,
                [
                  {
                    value: "story",
                    label: "Story",
                    hint: "Nobody dies; the fallen get back up after the fight.",
                  },
                  { value: "standard", label: "Standard", hint: "The rules as written." },
                  {
                    value: "deadly",
                    label: "Deadly",
                    hint: "Foes have half as many hit points again; death is final.",
                  },
                ],
                setDifficulty,
              ),
            },
            {
              id: "narration",
              label: "Narration",
              span: "m" as const,
              summary: cap(narration),
              about: "How much the DM writes each turn.",
              choice: optionChoice(
                narration,
                [
                  { value: "brief", label: "Brief", hint: "A short paragraph, about 40–90 words." },
                  { value: "standard", label: "Standard", hint: "About 70–170 words." },
                  {
                    value: "rich",
                    label: "Rich",
                    hint: "Long, detailed scenes, about 130–260 words.",
                  },
                ],
                setNarration,
              ),
            },
            {
              id: "language",
              label: "The DM speaks",
              span: "s" as const,
              summary: language === "de" ? "Deutsch" : "English",
              about: "The language the DM narrates and speaks in.",
              choice: optionChoice(
                language,
                [
                  { value: "en", label: "English" },
                  { value: "de", label: "Deutsch" },
                ],
                setLanguage,
              ),
            },
          ]}
        />
      </SetupSection>
      {create.error && <ErrorAlert message={create.error.message} />}
    </SetupBriefing>
  );
}

function quickMember(q: {
  name: string;
  speciesId: string;
  classId: string;
  backgroundId: string;
}): NewPartyMember {
  return {
    kind: "quick",
    name: q.name.trim(),
    speciesId: q.speciesId,
    classId: q.classId,
    backgroundId: q.backgroundId,
    control: "player",
  };
}
