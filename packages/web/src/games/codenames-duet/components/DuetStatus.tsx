import { TOTAL_AGENTS } from "@boardgames/core/games/codenames-duet/manifest";
import type { ReactNode } from "react";
import { MicroLabel, PipMeter } from "../../../components/ui";
import { TONE_TEXT } from "../../../components/ui/tones";
import { cn } from "../../../lib/cn";
import { RailCard, RailStat } from "../../codenames/table";
import { timerNote } from "../logic";
import { TimerTokens } from "./TimerTokens";

// Duet's two status cards — the agents still to find and the timer — drawn
// the same in the game's rail (`DuetPanel`) and the table Companion
// (`campaign/TableTracker`), on the table kit's `RailCard`.

/** The agents still to find, as a number and a row of pips; `children` = the pair under it. */
export function AgentsCard({
  found,
  active = false,
  children,
}: {
  found: number;
  /** The game is on: the card is raised with the green bar. */
  active?: boolean;
  children?: ReactNode;
}) {
  const left = TOTAL_AGENTS - found;
  return (
    <RailCard active={active} accentBg="bg-cn-green">
      <RailStat label={<MicroLabel>Agents</MicroLabel>} value={left} unit="to find" />
      <PipMeter
        className="mt-2"
        total={TOTAL_AGENTS}
        filled={found}
        fillClass="bg-cn-green"
        title={`${found} of ${TOTAL_AGENTS} found, ${left} to find`}
      />
      {children}
    </RailCard>
  );
}

/** The turns left as timer tokens, amber in sudden death, with what a mistake costs now. */
export function TimerCard({
  tokens,
  tokensTotal,
  mistakesLeft,
  mistakesTotal,
  suddenDeath,
  warn = suddenDeath,
  size = "sm",
}: {
  tokens: number;
  tokensTotal: number;
  mistakesLeft: number | null;
  mistakesTotal: number | null;
  suddenDeath: boolean;
  /** Amber: the timer is running out (`timerRunningOut`; sudden death by default). */
  warn?: boolean;
  /** `lg`: the Companion's thumb-sized tokens. */
  size?: "sm" | "lg";
}) {
  return (
    <RailCard warn={warn}>
      <RailStat
        label={<MicroLabel>{suddenDeath ? "Sudden death" : "Turns left"}</MicroLabel>}
        value={tokens}
        unit={`/ ${tokensTotal}`}
        size="sm"
      />
      <div className="mt-2">
        <TimerTokens
          tokens={tokens}
          tokensTotal={tokensTotal}
          mistakesLeft={mistakesLeft}
          mistakesTotal={mistakesTotal}
          size={size}
        />
      </div>
      <p className={cn("mt-2 text-3xs", suddenDeath ? TONE_TEXT.amber : "text-fg-secondary")}>
        {timerNote({ suddenDeath, mistakesLeft, mistakesTotal })}
      </p>
    </RailCard>
  );
}
