import { bgaListing } from "@boardgames/core/bga/games";
import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useCurrentUser } from "../../hooks/useCurrentUser.ts";
import { useGameShell } from "../../hooks/useGameShell";
import { cn } from "../../lib/cn";
import { UserIcon, UsersIcon } from "../icons";
import { JoinRoom } from "../multiplayer";
import { BriefingCard, BriefingCardRow, SetupBriefing, SetupSection } from "../setup";
import { TONE_COLOR, TONE_TEXT } from "../ui";

function resolvePlayerName(sessionName: string | null | undefined): string {
  const trimmed = sessionName?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "Player";
}

/**
 * Shown instead of the create/join step while a SOLO game is still in
 * progress on the shared session. Multiplayer and solo can't run side by
 * side (one WebSocket, one active game session), so the player must
 * explicitly abandon the solo game — or go back to it — before entering
 * a room. Without this gate the room flow used to "start" with the solo
 * game's state and dump the player back onto their solo board. The same
 * Briefing as the step it stands in for: the two ways on as its cards.
 */
function AbandonSoloPrompt({
  title,
  onResume,
  onAbandon,
}: {
  title: string;
  onResume: () => void;
  onAbandon: () => void;
}) {
  return (
    <SetupBriefing title={title} eyebrow="Multiplayer · online room">
      <SetupSection label="Your solo game is still on" aside="Playing online ends it">
        <BriefingCardRow>
          <BriefingCard
            kind="mode"
            index={0}
            name="Back to your solo game"
            description="Carry on where you left off"
            meta={
              <span className={cn("flex items-center gap-1.5", TONE_TEXT.sky)}>
                <UserIcon className="h-3.5 w-3.5" />
                On your own
              </span>
            }
            accentColor={TONE_COLOR.sky}
            onClick={onResume}
          />
          <BriefingCard
            kind="mode"
            index={1}
            name="Abandon and play online"
            description="End the solo game and open a room"
            meta={
              <span className={cn("flex items-center gap-1.5", TONE_TEXT.rose)}>
                <UsersIcon className="h-3.5 w-3.5" />
                Ends your solo game
              </span>
            }
            accentColor={TONE_COLOR.rose}
            onClick={onAbandon}
          />
        </BriefingCardRow>
      </SetupSection>
    </SetupBriefing>
  );
}

/**
 * Route element at `/play/:slug/mp/join`. Wraps the generic `<JoinRoom>`
 * form with the shell's mp projection.
 *
 * Once `mp.createRoom` (or `joinRoom`) succeeds the server pushes
 * `room-created` / `room-joined` and `mp.roomCode` becomes set. The
 * effect below observes that transition and navigates to the lobby URL
 * for that code — which becomes the canonical "I am in this room" URL.
 * Refresh on `/mp/lobby/:roomCode` later re-attaches via the rejoin path
 * baked into the lobby route.
 *
 * The player name comes from the auth session — every visitor is signed
 * in, so prompting for a name on top of that is redundant. We also clear
 * any stale connection error on mount so a previous "Host left the room"
 * / "Room ABCD not found" notice from an earlier session doesn't follow
 * the user back to this clean-slate entry screen.
 */
export default function JoinRoomRoute() {
  const navigate = useNavigate();
  const { def, game, mp, session } = useGameShell();
  const { user } = useCurrentUser();
  const playerName = resolvePlayerName(user?.name);

  // Wipe any error left over from the previous MP attempt — a "Host left"
  // close or a "Room ABCD not found" rejoin failure shouldn't greet the
  // user when they come back to start fresh.
  useEffect(() => {
    session.clearError();
    // Run once on mount; clearError is stable across renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (mp.roomCode) {
      navigate(`/play/${def.slug}/mp/lobby/${mp.roomCode}`, { replace: true });
    }
  }, [mp.roomCode, def.slug, navigate]);

  // A FINISHED solo game (result shown, never reset) doesn't need a
  // prompt — release the dead session quietly so the join form renders.
  useEffect(() => {
    if (game.view && game.result != null) game.reset();
  }, [game.view, game.result, game.reset]);

  // No online rooms for this game yet (its Multiplayer card is disabled):
  // a typed or bookmarked URL goes back to the menu instead of offering a
  // room the server can't host.
  if (def.multiplayerComingSoon) {
    return <Navigate to={`/play/${def.slug}`} replace />;
  }

  // An in-progress solo game must be explicitly abandoned (or resumed)
  // before the player can create/join a room.
  if (game.view && game.result == null) {
    return (
      <AbandonSoloPrompt
        title={def.title}
        onResume={() => navigate(`/play/${def.slug}/solo`)}
        onAbandon={() => game.reset()}
      />
    );
  }

  return (
    <JoinRoom
      title={def.title}
      onCreateRoom={() => mp.createRoom(playerName)}
      onJoinRoom={(code) => mp.joinRoom(code, playerName)}
      bga={
        bgaListing(def.slug)
          ? {
              onPlay: def.bgaConnect?.play
                ? () => navigate(`/play/${def.slug}/mp/bga/play`)
                : undefined,
              onMirror: def.bgaConnect?.mirror
                ? () => navigate(`/play/${def.slug}/mp/bga/mirror`)
                : undefined,
            }
          : null
      }
      error={mp.error}
    />
  );
}
