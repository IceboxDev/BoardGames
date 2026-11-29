import type { MatchOutcomeLastStanding, Participant } from "@boardgames/core/history/types";
import { Badge } from "../../ui/Badge";
import { Button } from "../../ui/Button";
import { durakOutOrder, ordinal, withDurakOutOrder } from "../durak-record";
import type { PickerUser } from "../ParticipantPicker";
import { PlayerRow } from "../PlayerRow";
import { GroupLabel, OutcomeFormShell } from "./shared";

// Durak: tap players "Out" in the order they emptied their hand. The first
// out wins; once everyone but one is out, that one is the durak. Stored as a
// last-standing outcome (see ../durak-record.ts).

type Props = {
  users: PickerUser[];
  value: MatchOutcomeLastStanding;
  onChange: (next: MatchOutcomeLastStanding) => void;
};

export function DurakForm({ users, value, onChange }: Props) {
  const outOrder = durakOutOrder(value.players);

  function setPlayers(players: MatchOutcomeLastStanding["players"], order: readonly string[]) {
    const kept = order.filter((id) => players.some((p) => p.userId === id));
    onChange({ ...value, players: withDurakOutOrder(players, kept) });
  }

  function setParticipants(participants: Participant[]) {
    setPlayers(
      participants.map((p) => ({ userId: p.userId, displayName: p.displayName })),
      outOrder,
    );
  }

  function toggleOut(userId: string) {
    const order = outOrder.includes(userId)
      ? outOrder.filter((id) => id !== userId)
      : [...outOrder, userId];
    setPlayers(value.players, order);
  }

  return (
    <OutcomeFormShell
      users={users}
      selectedIds={value.players.map((p) => p.userId)}
      onParticipants={setParticipants}
    >
      {value.players.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <GroupLabel>
            Mark players out in the order they emptied their hand. The first out wins; the last one
            holding cards is the durak.
          </GroupLabel>
          {value.players.map((p) => {
            const durak = p.eliminationOrder !== undefined;
            const out = p.survivorRank !== undefined;
            return (
              <PlayerRow
                key={p.userId}
                name={p.displayName}
                nameClassName={durak ? "text-rose-300" : out ? "text-amber-100" : "text-fg-primary"}
                right={
                  <>
                    {durak ? (
                      <Badge tone="rose">Durak</Badge>
                    ) : out ? (
                      <Badge tone={p.survivorRank === 1 ? "amber" : "neutral"}>
                        {p.survivorRank === 1
                          ? "Won · 1st out"
                          : `${ordinal(p.survivorRank ?? 0)} out`}
                      </Badge>
                    ) : (
                      <span className="text-xs text-fg-muted">Holding cards</span>
                    )}
                    {!durak && (
                      <Button variant="secondary" size="xs" onClick={() => toggleOut(p.userId)}>
                        {out ? "Undo" : "Out"}
                      </Button>
                    )}
                  </>
                }
              />
            );
          })}
        </div>
      )}
    </OutcomeFormShell>
  );
}
