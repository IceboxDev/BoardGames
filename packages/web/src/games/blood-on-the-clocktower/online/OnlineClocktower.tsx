import type {
  OnlineAction,
  PlayerAction,
} from "@boardgames/core/games/blood-on-the-clocktower/online/actions";
import { BotcViewSchema } from "@boardgames/core/games/blood-on-the-clocktower/online/view";
import type { SeatRequest } from "@boardgames/core/machines/seats";
import { useMemo } from "react";
import { BoardFallback } from "../../../components/RouteFallback";
import { ErrorAlert } from "../../../components/ui";
import { type GameSource, useOptionalGameShell } from "../../../hooks/useGameShell";
import { type SoloStart, useSessionFlow } from "../../../hooks/useSessionFlow";
import { artUrl, residentUrl } from "../art";
import { BotsSetup, type BotsSetupChoice } from "./BotsSetup";
import { type BotcOnlineApi, BotcOnlineContext, type StAction, stamp } from "./context";
import { PlayerScreen } from "./player/PlayerScreen";
import { StorytellerScreen } from "./storyteller/StorytellerScreen";

/** Singleplayer: you in your chosen seat, an AI bot (of the chosen level) in every other. */
function toSoloStart(choice: BotsSetupChoice): SoloStart {
  const seats = Array.from(
    { length: choice.players + 1 },
    (_, i): SeatRequest =>
      i === choice.seat ? { kind: "human" } : { kind: "ai", strategy: choice.tier },
  );
  return { seats, config: choice.config };
}

/**
 * The online game: one Storyteller (room seat 0) and the players, each on
 * their own screen. The view the server sent decides which screen this is —
 * the Storyteller's carries the Grimoire, a player's only what they may know.
 * In a room every seat is a person; solo (Singleplayer) the rest are bots.
 */
export default function OnlineClocktower({ source = "mp" }: { source?: GameSource }) {
  const flow = useSessionFlow<unknown, OnlineAction, unknown, BotsSetupChoice>(source, {
    toSoloStart,
  });
  const review = useOptionalGameShell()?.replay !== undefined;
  const parsed = useMemo(
    () => (flow.view === null ? null : BotcViewSchema.safeParse(flow.view)),
    [flow.view],
  );

  const api = useMemo((): BotcOnlineApi | null => {
    if (!parsed?.success) return null;
    const view = parsed.data;
    // Seat 0 is the Storyteller's book; a bot is its resident's portrait; a person their picture.
    const pictures = view.names.map((name, seat) =>
      seat === 0
        ? (artUrl("token-storyteller") ?? null)
        : flow.seats[seat]?.kind === "human"
          ? (flow.seats[seat]?.image ?? null)
          : (residentUrl(name) ?? null),
    );
    return {
      view,
      act: (action: PlayerAction) => flow.sendAction(action),
      st: (action: StAction) => {
        if (view.role === "storyteller") flow.sendAction(stamp(action, view.rev));
      },
      error: flow.error,
      endActions: flow.endActions,
      review,
      pictures,
    };
  }, [parsed, flow.sendAction, flow.error, flow.endActions, flow.seats, review]);

  if (flow.phase === "setup") return <BotsSetup onStart={flow.start} error={flow.error} />;
  if (parsed && !parsed.success) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <ErrorAlert message="This game sent something the page doesn't understand — reload to get the latest version." />
      </div>
    );
  }
  if (!api) return <BoardFallback />;
  return (
    <BotcOnlineContext.Provider value={api}>
      {api.view.role === "storyteller" ? <StorytellerScreen /> : <PlayerScreen />}
    </BotcOnlineContext.Provider>
  );
}
