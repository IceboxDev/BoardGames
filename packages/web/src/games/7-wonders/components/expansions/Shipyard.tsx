import type { Fleet } from "@boardgames/core/games/7-wonders/types";
import { FLEETS } from "@boardgames/core/games/7-wonders/types";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "../../../../lib/cn";
import { SHIPYARDS_SHEET, sheetStyle, shipyardArt } from "../../logic/expansion-art";
import { FLEET_HEX, FLEET_LABEL, FLEET_ROLE } from "../../logic/expansions";

/** The printed Shipyard's shape (600 × 1300). */
const SHIPYARD_ASPECT = SHIPYARDS_SHEET.cellW / SHIPYARDS_SHEET.cellH;

/**
 * Where a ship sits on the printed board, as a share of it: four tracks side
 * by side (red, yellow, blue, green), each with a black berth per space from
 * the harbour (0, bottom) to the open sea (6, top). Measured on the scans.
 */
const BERTH_X = (track: number) => 0.075 + 0.25 * track;
const BERTH_Y = [0.894, 0.73, 0.596, 0.46, 0.317, 0.19, 0.058] as const;

/**
 * A city's Shipyard (Armada): the printed board with its four Fleets as
 * ships in their berths. A ship that moves sails up its track.
 */
export default function Shipyard({
  shipyard,
  fleets,
  className,
}: {
  shipyard: number;
  fleets: Record<Fleet, number>;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const art = shipyardArt(shipyard);
  const summary = FLEETS.map((f) => `${FLEET_LABEL[f]} ${fleets[f]}/6`).join(", ");
  return (
    <div
      role="img"
      aria-label={`Shipyard: ${summary}`}
      className={cn(
        "relative shrink-0 overflow-hidden rounded-card-lg bg-sky-950 shadow-xl ring-1 ring-black/60",
        className,
      )}
      style={{ aspectRatio: `${SHIPYARD_ASPECT}`, ...(art && sheetStyle(art)) }}
    >
      {FLEETS.map((fleet, track) => {
        const space = Math.max(0, Math.min(6, fleets[fleet]));
        return (
          <motion.span
            key={fleet}
            title={`${FLEET_LABEL[fleet]} (${FLEET_ROLE[fleet]}): space ${space} of 6`}
            className="absolute block h-[4.5%] w-[11%] -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-black/70"
            initial={false}
            animate={{ top: `${BERTH_Y[space] * 100}%` }}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 160, damping: 22 }}
            style={{
              left: `${BERTH_X(track) * 100}%`,
              background: `radial-gradient(circle at 35% 30%, ${FLEET_HEX[fleet]}, ${FLEET_HEX[fleet]}99 60%, #0008)`,
              boxShadow: "0 2px 5px rgb(0 0 0 / 0.7), inset 0 1px 0 rgb(255 255 255 / 0.4)",
            }}
          />
        );
      })}
    </div>
  );
}

/** Phones: the four Fleets as four short tracks of pips, one row each. */
export function FleetTracks({
  fleets,
  className,
}: {
  fleets: Record<Fleet, number>;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-2 gap-x-3 gap-y-1", className)}>
      {FLEETS.map((fleet) => (
        <span
          key={fleet}
          className="flex items-center gap-1"
          title={`${FLEET_LABEL[fleet]} (${FLEET_ROLE[fleet]}): space ${fleets[fleet]} of 6`}
        >
          <span className="w-12 shrink-0 truncate text-4xs font-semibold uppercase tracking-label text-fg-muted">
            {fleet}
          </span>
          {Array.from({ length: 6 }, (_, k) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the six spaces of a track
              key={k}
              className="h-2 w-2 rounded-full ring-1 ring-black/40"
              style={{ backgroundColor: k < fleets[fleet] ? FLEET_HEX[fleet] : "transparent" }}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
