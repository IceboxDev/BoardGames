// Which scene tells which fact. A slide is drawn by its fact id when the id
// has a scene of its own, else by its kind — so a frozen story, or a fact
// added later, always has a scene.

import type { WrappedSlide, WrappedStory } from "@boardgames/core/protocol";
import type { ReactNode } from "react";
import { BoxCoverScene, BoxOpenScene, RoundScene } from "./bookends.tsx";
import {
  BoxSpotlightScene,
  CubeTowersScene,
  DealScene,
  isPlaceRanking,
  PilesScene,
  PlaceTilesScene,
} from "./collections.tsx";
import {
  DiceScene,
  PercentBagScene,
  SandTimerScene,
  ScoreTrackScene,
  StatPlateScene,
  StreakScene,
} from "./numbers.tsx";
import {
  AwardScene,
  AwardsBoardScene,
  CharacterScene,
  DuelScene,
  EnvelopeScene,
  TableScene,
} from "./people.tsx";
import { statScene } from "./rules.ts";

type Stat = Extract<WrappedSlide, { kind: "stat" }>;

function StatScene({ slide, story }: { slide: Stat; story: WrappedStory }): ReactNode {
  switch (statScene(slide)) {
    case "box-open":
      return <BoxOpenScene slide={slide} story={story} />;
    case "guess":
      return <ScoreTrackScene slide={slide} story={story} guess />;
    case "track":
      return <ScoreTrackScene slide={slide} story={story} />;
    case "dice":
      return <DiceScene slide={slide} story={story} />;
    case "streak":
      return <StreakScene slide={slide} story={story} />;
    case "timer":
      return <SandTimerScene slide={slide} story={story} />;
    case "bag":
      return <PercentBagScene slide={slide} story={story} />;
    case "plate":
      return <StatPlateScene slide={slide} story={story} />;
  }
}

export function SceneView({ slide, story }: { slide: WrappedSlide; story: WrappedStory }) {
  switch (slide.kind) {
    case "chapter":
      return <RoundScene slide={slide} />;
    case "stat":
      return <StatScene slide={slide} story={story} />;
    case "ranking":
      return isPlaceRanking(slide) ? (
        <PlaceTilesScene slide={slide} />
      ) : (
        <DealScene slide={slide} story={story} />
      );
    case "chart":
      return slide.chart === "columns" ? (
        <CubeTowersScene slide={slide} />
      ) : (
        <PilesScene slide={slide} />
      );
    case "person":
      return <TableScene slide={slide} story={story} />;
    case "versus":
      return <DuelScene slide={slide} story={story} />;
    case "game":
      return <BoxSpotlightScene slide={slide} story={story} dusty={slide.id === "shelf-dust"} />;
    case "archetype":
      return <CharacterScene slide={slide} story={story} />;
    case "award":
      return <AwardScene slide={slide} story={story} />;
    case "awards-board":
      return <AwardsBoardScene slide={slide} story={story} />;
    case "verdict":
      return <EnvelopeScene slide={slide} story={story} />;
    case "summary":
      return <BoxCoverScene slide={slide} story={story} />;
  }
}
