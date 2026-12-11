import { skyTeamManifest } from "@boardgames/core/games/sky-team/manifest";
import { useMemo, useState } from "react";
import {
  SetupBriefing,
  SetupChoiceCards,
  SetupFooter,
  SetupOptionRows,
  SetupSection,
} from "../../../components/setup";
import { TONE_COLOR } from "../../../components/ui";
import { SCENARIO_CARDS } from "../scenarios";
import ScenarioPicker from "./ScenarioPicker";

/** A solo flight: the scenario, the seat you fly and your AI partner. */
export interface SkyTeamSoloSetup {
  scenarioId: string;
  seat: 0 | 1;
  strategy: string;
}

interface Props {
  onStart: (setup: SkyTeamSoloSetup) => void;
}

// The seats as the briefing's card row: Sky Team has one AI, so the row every
// other game spends on AI levels holds the choice it does have.
const SEATS = [
  {
    id: "0",
    label: "Pilot",
    description: "Deploys the landing gear. Your AI co-pilot takes the orange side.",
    meta: <span className="text-sky-300">Blue side</span>,
    accentColor: TONE_COLOR.sky,
  },
  {
    id: "1",
    label: "Co-Pilot",
    description: "Deploys the flaps. Your AI pilot takes the blue side.",
    meta: <span className="text-amber-300">Orange side</span>,
    accentColor: TONE_COLOR.amber,
  },
];

const STRATEGIES = skyTeamManifest.strategies;

const DEFAULT_SCENARIO_SLUG = SCENARIO_CARDS.find((s) => s.backendId != null)?.slug ?? "yul-green";

/**
 * Sky Team's briefing: your seat as the card row (where other games choose
 * their AI, so the row sits in the same place), then the destination gallery
 * in the leftover height. Fits the screen without scrolling.
 */
export default function SetupScreen({ onStart }: Props) {
  const [scenarioSlug, setScenarioSlug] = useState(DEFAULT_SCENARIO_SLUG);
  const [seat, setSeat] = useState<0 | 1>(0);
  const strategyId = STRATEGIES[0]?.id ?? "";

  const selectedCard = useMemo(
    () => SCENARIO_CARDS.find((s) => s.slug === scenarioSlug),
    [scenarioSlug],
  );
  const partner = STRATEGIES.find((s) => s.id === strategyId);

  const start = () => {
    const backendId = selectedCard?.backendId ?? "yul-montreal";
    onStart({ scenarioId: backendId, seat, strategy: strategyId });
  };

  return (
    <SetupBriefing
      title="Sky Team"
      eyebrow="Solo · you + an AI co-pilot"
      footer={<SetupFooter startLabel="Start flight" onStart={start} />}
    >
      <SetupSection label="Your seat" aside={partner ? `AI partner: ${partner.label}` : undefined}>
        <SetupChoiceCards
          label="Your seat"
          choices={SEATS}
          value={String(seat)}
          onChange={(id) => setSeat(id === "1" ? 1 : 0)}
          kind="seat"
        />
      </SetupSection>
      {/* The gallery fills the leftover height from `sm` up; a phone shows the
          chosen destination as one row and opens the gallery in a sheet. */}
      <div className="hidden min-h-0 flex-1 flex-col sm:flex">
        <SetupSection label="Destination" grow>
          <div className="min-h-64 flex-1 lg:min-h-0">
            <ScenarioPicker selectedSlug={scenarioSlug} onSelect={setScenarioSlug} />
          </div>
        </SetupSection>
      </div>
      <div className="sm:hidden">
        <SetupSection label="Flight">
          <SetupOptionRows
            options={[
              {
                id: "destination",
                label: "Destination",
                summary: selectedCard ? `${selectedCard.airportCode} · ${selectedCard.city}` : "—",
                about:
                  "The airport you fly to. Each destination has its own approach and challenges.",
                control: (
                  <div className="h-[60dvh] w-full">
                    <ScenarioPicker selectedSlug={scenarioSlug} onSelect={setScenarioSlug} />
                  </div>
                ),
              },
            ]}
          />
        </SetupSection>
      </div>
    </SetupBriefing>
  );
}
