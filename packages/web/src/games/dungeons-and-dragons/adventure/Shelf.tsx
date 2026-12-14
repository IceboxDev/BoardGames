import type { RunSummary } from "@boardgames/core/protocol";
import { CampaignGallery, SetupBriefing, SetupSection } from "../../../components/setup";
import { Button, EmptyState, ErrorAlert, LoadingState } from "../../../components/ui";
import { useAdventures, useRuns } from "./api";
import { ADVENTURE_TIERS, adventureTiles } from "./shelves";

/**
 * The shelf: the first screen of D&D Singleplayer. Adventures you're in the
 * middle of come first (Continue); below, every published adventure as a big
 * painted button — always shown, even when there is only one, so starting one
 * is a choice the player makes, never a screen they're dropped into. A tap on
 * an adventure opens its hero screen.
 */
export function AdventureShelf({
  onChoose,
  onContinue,
}: {
  onChoose: (packId: string) => void;
  onContinue: (runId: string) => void;
}) {
  const adventures = useAdventures();
  const runs = useRuns();
  const list = adventures.data?.adventures ?? [];

  if (adventures.isPending) return <LoadingState label="Opening the shelf…" />;
  if (adventures.error) return <ErrorAlert message="Couldn't load the adventures." />;
  if (list.length === 0) {
    return (
      <EmptyState
        title="No adventures yet"
        description="An adventure appears here once it has been prepared for solo play."
      />
    );
  }

  const active = (runs.data?.runs ?? []).filter((r) => r.status === "active");
  const playing = new Set(active.map((r) => r.packId));
  return (
    <SetupBriefing
      title="Solo adventures"
      eyebrow="Dungeons & Dragons · an AI Dungeon Master"
      blurb="Pick an adventure, make your hero, and an AI Dungeon Master runs it for you and your companions."
    >
      {active.length > 0 && (
        <SetupSection label="Continue">
          <div className="flex flex-wrap gap-2">
            {active.slice(0, 4).map((r: RunSummary) => (
              <Button key={r.id} variant="tinted" tone="amber" onClick={() => onContinue(r.id)}>
                {r.heroName} · {r.adventureTitle} · {r.locationName}
                {r.with.length > 0 && ` · with ${r.with.join(", ")}`}
              </Button>
            ))}
          </div>
        </SetupSection>
      )}
      <SetupSection label={`Adventures · ${list.length}`}>
        <CampaignGallery
          noun="adventure"
          titleFont="fantasy"
          searchable={list.length > 12}
          groups={ADVENTURE_TIERS}
          campaigns={adventureTiles(list, (a) => ({
            tags: playing.has(a.id) ? [{ label: "In progress", tone: "amber" as const }] : [],
          }))}
          onOpen={onChoose}
        />
      </SetupSection>
    </SetupBriefing>
  );
}
