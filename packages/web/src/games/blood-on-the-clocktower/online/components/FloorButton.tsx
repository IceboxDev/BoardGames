import { Button } from "../../../../components/ui";
import { useBotc } from "../context";
import { floorLabel } from "../feed";
import { seatPicture } from "../helpers";
import { ArtImg, SeatFace } from "./Art";

// "Hear Ada": the AI bots speak one at a time, and only when a player in the
// circle asks (core ai/floor.ts). The judge has already picked who speaks next
// and their line is being written in the background; pressing this says it —
// at once if it's written, else the moment it is.

export function FloorButton({ className }: { className?: string }) {
  const { view, act, review, pictures } = useBotc();
  if (review || view.role !== "player" || !view.floor) return null;
  const { label, disabled } = floorLabel(view.floor, view.names);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className={className}
      disabled={disabled}
      title={
        view.floor.status === "ready"
          ? "Their line is written: hear it now"
          : "Their line is being written: it comes as soon as it's ready"
      }
      onClick={() => act({ kind: "hear-next" })}
    >
      <SeatFace
        name={view.names[view.floor.speaker] ?? ""}
        picture={seatPicture(pictures, view.names, view.floor.speaker)}
        className="size-6 text-sm"
      />
      <ArtImg name="icon-hear" className="size-5" />
      {label}
    </Button>
  );
}
