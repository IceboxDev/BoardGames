import { ResistanceAiRecordSchema } from "@boardgames/core/games/the-resistance/ai/types";
import { ResistanceReplayLogSchema } from "@boardgames/core/games/the-resistance/record";
import { useMemo } from "react";
import { Button, ErrorAlert, PageMain } from "../../../components/ui";
import type { ReplayProps } from "../../types";
import { operativeUrl } from "../art";
import { finishedPerspectives, seatNamer } from "../logic/solver";
import { GameOver } from "./GameOver";
import { SolverDashboard } from "./solver/SolverDashboard";

/** A finished online match: the debrief, as it stood when the game ended. The Solver opens from it. */
export default function ResistanceReplay({ game, onBack, match }: ReplayProps) {
  const parsed = useMemo(() => ResistanceReplayLogSchema.safeParse(game), [game]);
  if (!parsed.success) {
    return (
      <PageMain width="md">
        <ErrorAlert message="This replay isn't a Resistance game log." />
      </PageMain>
    );
  }
  const log = parsed.data;
  const minds = ResistanceAiRecordSchema.safeParse(log.ai).data?.minds ?? {};
  const notebooks = Object.fromEntries(Object.entries(minds).map(([s, m]) => [s, m.notes]));
  const seat = match?.viewerSeat ?? -1;
  // v2 logs keep the names the game was played under; older ones have none.
  const names = Array.from(
    { length: log.playerCount },
    (_, i) => log.names?.[i] || match?.seats.find((s) => s.seat === i)?.name || `Player ${i + 1}`,
  );
  const people = new Set(match?.seats.filter((s) => s.kind === "human").map((s) => s.seat));
  return (
    <GameOver
      record={log}
      seat={seat}
      role={(log.finalRoles ?? log.roles)?.[seat] ?? null}
      notebooks={notebooks}
      names={names}
      pictures={names.map((n, i) => (people.has(i) ? undefined : operativeUrl(n)))}
      actions={onBack ? [{ label: "Back to history", variant: "primary", onClick: onBack }] : []}
    />
  );
}

export function ReplayDashboard({
  record,
  onBack,
  names,
}: {
  record: ReturnType<typeof ResistanceReplayLogSchema.parse>;
  onBack?: () => void;
  names?: readonly (string | null)[];
}) {
  const named = useMemo(
    () => (names ? { ...record, names: names.map((n, i) => n ?? `P${i + 1}`) } : record),
    [record, names],
  );
  const perspectives = useMemo(() => finishedPerspectives(named, seatNamer(named.names)), [named]);
  return (
    <PageMain width="full" padding="tight" className="overflow-y-auto">
      <SolverDashboard
        record={named}
        perspectives={perspectives}
        phoneMenu={
          onBack
            ? [{ id: "back-to-history", label: "Back to history", group: "end", onSelect: onBack }]
            : []
        }
        header={
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-semibold text-fg-strong">
              {record.winner === "resistance" ? "Resistance win" : "Spy win"} · {record.playerCount}{" "}
              players
            </h1>
            {onBack && (
              <Button size="sm" variant="secondary" className="max-lg:hidden" onClick={onBack}>
                Back
              </Button>
            )}
          </div>
        }
      />
    </PageMain>
  );
}
