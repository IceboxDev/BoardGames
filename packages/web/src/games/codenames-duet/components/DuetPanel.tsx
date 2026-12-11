import type { DuetPlayerView } from "@boardgames/core/games/codenames-duet/types";
import { Badge, MicroLabel } from "../../../components/ui";
import { SeatRow, SeatStatus, TeamChat } from "../../codenames/table";
import { cityName, missionNumbers } from "../campaign/mission-copy";
import { sideLabel, timerRunningOut } from "../logic";
import { AgentsCard, TimerCard } from "./DuetStatus";

// The left rail: the mission's progress (agents still to find of 15), the timer as
// a row of tokens, the pair (pictures, AI tier, who is thinking, who dropped
// out — the same rows as Codenames' teams), and — when the partner is a
// person — the pair's chat.

const GREEN = { bg: "bg-cn-green", ring: "ring-cn-green" };

export function DuetPanel({
  view,
  names,
  images,
  onChat,
}: {
  view: DuetPlayerView;
  names: readonly (string | null)[];
  /** People's profile pictures by seat; null = the role icon. */
  images: readonly (string | null)[];
  onChat: (text: string) => void;
}) {
  const suddenDeath = view.phase === "sudden-death";
  const partner = view.seat === 0 ? 1 : view.seat === 1 ? 0 : null;
  const partnerSeat = partner === null ? null : view.seats[partner];
  // A partner the AI stands in for is still a person: the chat waits for them.
  const chat =
    partnerSeat !== null && (!partnerSeat.ai || partnerSeat.standIn) && view.phase !== "over";
  return (
    <div className="flex min-h-0 flex-col gap-3">
      {view.campaign && (
        <Badge tone="accent" shape="pill" size="md" className="flex w-full justify-between gap-2">
          <span className="truncate">Campaign · {cityName(view.campaign.city)}</span>
          <span className="tabular-nums">{missionNumbers(view.campaign.city)}</span>
        </Badge>
      )}
      <AgentsCard found={view.agentsFound} active={view.phase !== "over"}>
        <ul className="mt-2.5 flex flex-col gap-1">
          {view.seats.map((s) => (
            <SeatRow
              key={s.seat}
              name={sideLabel(s.seat, names)}
              image={images[s.seat] ?? null}
              ai={s.ai}
              tier={s.standIn ? null : s.tier}
              you={s.seat === view.seat}
              marker={GREEN}
              away={s.awaySince !== null && !s.standIn}
              status={
                <SeatStatus
                  thinking={view.aiThinking === s.seat}
                  presence={s}
                  idle={`${view.agentsLeft[s.seat]} on key`}
                />
              }
            />
          ))}
        </ul>
      </AgentsCard>

      <TimerCard
        tokens={view.tokens}
        tokensTotal={view.tokensTotal}
        mistakesLeft={view.mistakesLeft}
        mistakesTotal={view.mistakesTotal}
        suddenDeath={suddenDeath}
        warn={timerRunningOut(view)}
      />

      {chat && (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <MicroLabel>Chat</MicroLabel>
          <TeamChat
            lines={view.chat.map((m) => ({ from: sideLabel(m.seat, names), text: m.text }))}
            onSend={onChat}
            placeholder="Message your partner"
            lockedReason={view.canChat ? null : "You gave the clue — no hints until the turn ends."}
          />
        </div>
      )}
    </div>
  );
}
