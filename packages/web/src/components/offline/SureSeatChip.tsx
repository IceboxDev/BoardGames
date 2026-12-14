// Beside an invitee on a private night's guest list: does this guest have a
// sure seat (saved for them until they decline), or do they share the
// remaining seats first come, first served? Used by the lock-in dialog and
// the manage sheet, through MemberPicker's `renderAside`.

import { Chip } from "../ui/Chip";

export function SureSeatChip({
  name,
  sure,
  canAdd,
  disabled,
  onToggle,
}: {
  name: string;
  sure: boolean;
  /** False once every guest seat is saved: no more can be added. */
  canAdd: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  return (
    <Chip
      size="xs"
      shape="pill"
      tone="amber"
      pressed={sure}
      disabled={disabled || (!sure && !canAdd)}
      onClick={onToggle}
      aria-label={sure ? `${name} has a sure seat` : `${name} comes first come, first served`}
      title={
        sure
          ? "A seat is saved for them until they say no — tap to make it first come"
          : canAdd
            ? "First come, first served — tap to save them a seat"
            : "Every guest seat is already saved — add seats first"
      }
      className="w-20 shrink-0"
    >
      {sure ? "Sure seat" : "First come"}
    </Chip>
  );
}
