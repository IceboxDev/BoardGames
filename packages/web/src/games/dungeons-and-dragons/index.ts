import { lazy } from "react";
import type { PlayableModule } from "../types";
import dungeonMastersGuideUrl from "./assets/dungeon-masters-guide.pdf";
import monsterManualUrl from "./assets/monster-manual.pdf";
import playersHandbookUrl from "./assets/players-handbook.pdf";

// Two things under one entry. The Companion card is the DM's campaign tool for
// the physical table (under solo/* — its hall also opens the beamer/TTS screen
// for a second device). The Singleplayer card is the solo game: an AI Dungeon
// Master runs one of the preloaded adventures for you and your companions
// (solo/adventure, `adventure/`; server lib/dnd-solo, rules engine in
// core/games/dungeons-and-dragons). Multiplayer stays disabled until online
// play exists. Neither uses a server-side game machine: runs are event-sourced
// in the DB so a deploy never ends an adventure.
// The three core rulebooks render as tabs in the shared RulesViewer and are
// also listed on the in-game Sources screen.
export const DND_RULEBOOKS = [
  { label: "Player's Handbook", url: playersHandbookUrl },
  { label: "Dungeon Master's Guide", url: dungeonMastersGuideUrl },
  { label: "Monster Manual", url: monsterManualUrl },
];

export default {
  component: lazy(() => import("./DndTool")),
  extraMode: "singleplayer",
  extraModePath: "solo/adventure",
  soloMode: "companion",
  multiplayerComingSoon: true,
  rulesUrl: DND_RULEBOOKS,
  matchHistoryComponent: lazy(() => import("./DndMatchHistory")),
} satisfies PlayableModule;
