import { type ReactNode, useId } from "react";
import { Surface } from "../ui";
import { MicroLabel } from "../ui/Label";

// ── A room code, on one strip ───────────────────────────────────────────
//
// The code a room is reached by, read or typed in one place and one type ramp:
// the lobby's invite strip (the host reads it out and sends it) and the join
// screen's code field (a friend types it in) are the same strip — label and
// code on the left, a note beside them on a wide screen, the buttons on the
// right — so going from one screen to the other never changes how a code looks.

export function RoomCodePanel({
  label = "Room code",
  code,
  note,
  actions,
}: {
  label?: ReactNode;
  /** The code itself: a span to read, or an input to type into (given the label's id). */
  code: (labelId: string) => ReactNode;
  /** One sentence beside the code; wide screens only. */
  note?: ReactNode;
  actions?: ReactNode;
}) {
  const labelId = useId();
  return (
    <Surface
      variant="raised"
      radius="xl"
      padding="none"
      className="flex items-center gap-4 px-4 py-3"
    >
      <div className="flex min-w-0 flex-col">
        <MicroLabel id={labelId}>{label}</MicroLabel>
        {code(labelId)}
      </div>
      {note && <p className="hidden min-w-0 flex-1 text-sm text-fg-secondary md:block">{note}</p>}
      {actions && <div className="ml-auto flex shrink-0 gap-2">{actions}</div>}
    </Surface>
  );
}
