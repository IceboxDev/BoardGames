import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useGameShell } from "../../hooks/useGameShell";
import { gameFactsLine } from "../../lib/game-facts";
import { ModeSelect } from "../multiplayer";

/**
 * Route element rendered at the `/play/:slug` index — the mode picker. Every
 * game shows the same layout: its solo-group card (`def.soloMode`) and its
 * extra-mode card (`def.extraMode` at `def.extraModePath`) — Singleplayer in
 * the middle when it is either of them; an extra card with nowhere to go is a
 * nameless "Coming soon" in the first slot — the one Multiplayer card (rooms,
 * and Board Game Arena for a game BGA hosts; disabled while
 * `def.multiplayerComingSoon`), Match History, plus How to Play and AI
 * Tournament when the game has a rulebook / tournament results.
 */
export default function ModeSelectRoute() {
  const navigate = useNavigate();
  const { def, game } = useGameShell();
  const slug = def.slug;
  // A solo game left with "Leave for now" (or found parked after a reload)
  // is still on: Singleplayer continues it. A finished one is done with —
  // the menu is a fresh start, so it is let go rather than reopened.
  const soloInProgress = game.view !== null && game.result === null;
  const finished = game.result !== null;
  useEffect(() => {
    if (finished) game.reset();
  }, [finished, game.reset]);

  return (
    <ModeSelect
      title={def.title}
      eyebrow={gameFactsLine(def.bgg)}
      blurb={def.descriptions?.tight ?? null}
      art={def.thumbnail ?? null}
      soloMode={def.soloMode ?? "singleplayer"}
      extraMode={def.extraMode}
      onExtra={def.extraModePath ? () => navigate(`/play/${slug}/${def.extraModePath}`) : undefined}
      onSolo={() => navigate(`/play/${slug}/solo`)}
      soloInProgress={soloInProgress}
      onMultiplayer={() => navigate(`/play/${slug}/${def.multiplayerPath ?? "mp/join"}`)}
      multiplayerComingSoon={def.multiplayerComingSoon}
      onRules={def.rulesUrl ? () => navigate(`/play/${slug}/rules`) : undefined}
      onMatchHistory={() => navigate(`/play/${slug}/match-history`)}
      onTournament={def.tournamentResults ? () => navigate(`/play/${slug}/tournament`) : undefined}
    />
  );
}
