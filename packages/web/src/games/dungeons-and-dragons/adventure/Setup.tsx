import type { NewPartyMember } from "@boardgames/core/protocol";
import { useMemo, useState } from "react";
import {
  optionChoice,
  SetupBriefing,
  SetupChoiceCards,
  SetupFooter,
  SetupOptions,
  SetupSection,
} from "../../../components/setup";
import { Button, EmptyState, ErrorAlert, LoadingState } from "../../../components/ui";
import { adventureCover } from "../campaign-art";
import { useAdventures, useCreateRun } from "./api";
import { cap, quickHeroOptions } from "./quick-hero";

/**
 * A hero for this adventure: your own quick hero, or one of the adventure's
 * premades. Solo play never borrows the group's tabletop characters — those
 * belong to the DM tool and the table campaigns they were made for.
 */
type HeroPick = { kind: "premade"; id: string } | { kind: "quick" };

export function AdventureSetup({
  packId,
  onStarted,
}: {
  packId: string;
  onStarted: (runId: string) => void;
}) {
  const adventures = useAdventures();
  const create = useCreateRun();
  const adv = adventures.data?.adventures.find((a) => a.id === packId);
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
  // Companions are the adventure's own premades (the hero's pick excluded).
  const companionPool = useMemo(
    () =>
      premades
        .filter((p) => !(hero.kind === "premade" && hero.id === p.id))
        .map((p) => ({ id: p.id, label: p.name, meta: `${cap(p.classId)} · ${p.role}` })),
    [premades, hero],
  );
  const chosen = (companions ?? companionPool.slice(0, 2).map((c) => c.id)).filter((id) =>
    companionPool.some((c) => c.id === id),
  );

  if (adventures.isPending) return <LoadingState label="Opening the shelf…" />;
  if (adventures.error) return <ErrorAlert message="Couldn't load the adventures." />;
  if (!adv)
    return (
      <EmptyState
        title="Adventure not found"
        description="This adventure isn't available any more."
      />
    );

  const start = () => {
    const heroMember: NewPartyMember =
      hero.kind === "premade"
        ? { kind: "premade", premadeId: hero.id, control: "player" }
        : quickMember(quick);
    const party: NewPartyMember[] = [
      heroMember,
      ...chosen
        .slice(0, 3)
        .map((id): NewPartyMember => ({ kind: "premade", premadeId: id, control: "companion" })),
    ];
    create.mutate(
      { packId: adv.id, party, options: { difficulty, narration, language } },
      { onSuccess: ({ runId }) => onStarted(runId) },
    );
  };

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
  ];
  const heroValue = hero.kind === "quick" ? "quick" : `${hero.kind}:${hero.id}`;

  return (
    <SetupBriefing
      title={adv.title}
      eyebrow={`Solo adventure · levels ${adv.levelRange.min}–${adv.levelRange.max} · an AI Dungeon Master`}
      blurb={adv.tagline}
      art={adventureCover(adv.id) ?? adv.art}
      footer={
        <SetupFooter
          onStart={start}
          disabled={create.isPending || (hero.kind === "quick" && quick.name.trim() === "")}
          startLabel={create.isPending ? "The DM sets the scene…" : "Begin the adventure"}
        />
      }
    >
      <SetupSection label="Your hero">
        <SetupChoiceCards
          label="Your hero"
          choices={heroChoices}
          value={heroValue}
          onChange={(id) => {
            setCompanions(null);
            setHero(id === "quick" ? { kind: "quick" } : { kind: "premade", id: id.slice(8) });
          }}
        />
      </SetupSection>
      <SetupSection label="Party and options">
        <SetupOptions
          options={[
            ...(hero.kind === "quick" ? quickHeroOptions(quick, setQuick) : []),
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
