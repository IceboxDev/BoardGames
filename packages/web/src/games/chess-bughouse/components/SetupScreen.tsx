import type { TimeControl } from "@boardgames/core/games/chess/schemas";
import { bughouseManifest } from "@boardgames/core/games/chess-bughouse/manifest";
import { useState } from "react";
import { optionChoice } from "../../../components/setup";
import { PvAISetupScreen } from "../../../components/setup/PvAISetupScreen";
import { TimeControlPicker } from "../../chess/components/TimeControlPicker";
import { timeControlSummary } from "../../chess/logic/time-control";

export interface BughouseSetup {
  readonly strategy: string;
  /** The seat you play: 0 = A-White, 1 = A-Black, 2 = B-White, 3 = B-Black. */
  readonly seat: number;
  readonly timeControl: TimeControl | null;
}

/** Solo bughouse: you plus three bots — a bot partner and two bot opponents. */
export default function SetupScreen({ onStart }: { onStart: (setup: BughouseSetup) => void }) {
  const [seat, setSeat] = useState(0);
  const [timeControl, setTimeControl] = useState<TimeControl | null>({
    initialMs: 180_000,
    incrementMs: 0,
  });
  return (
    <PvAISetupScreen
      title="Chess Bughouse"
      manifest={bughouseManifest}
      eyebrow="Solo · you + 3 AI on two boards"
      onStart={(_n, strategy) => onStart({ strategy, seat, timeControl })}
      options={[
        {
          id: "seat",
          label: "Your seat",
          summary: seat === 0 ? "Board A · White" : "Board A · Black",
          span: "m",
          note: "Your partner is the bot on the other board, playing the other colour.",
          about:
            "Which colour you play on board A. Pieces you capture go to your partner's pocket.",
          choice: optionChoice(
            seat,
            [
              { value: 0, label: "Board A · White" },
              { value: 1, label: "Board A · Black" },
            ],
            setSeat,
          ),
        },
        {
          id: "time",
          label: "Time control",
          summary: timeControlSummary(timeControl),
          span: "l",
          about: "The clock every player on both boards plays on, with any time added per move.",
          control: <TimeControlPicker value={timeControl} onChange={setTimeControl} />,
        },
      ]}
    />
  );
}
