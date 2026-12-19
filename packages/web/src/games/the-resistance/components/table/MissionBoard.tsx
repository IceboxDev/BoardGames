import {
  failsNeeded,
  finalSuccess,
  teamSizeFor,
} from "@boardgames/core/games/the-resistance/rules";
import type { ResistancePlayerView } from "@boardgames/core/games/the-resistance/types";
import type { CSSProperties } from "react";
import { cn } from "../../../../lib/cn";
import { artBg, artUrl } from "../../art";

// The table's centre: five mission slots (team size, the two-Fail mark,
// each result with its Fail count) over the five rejected-team notches,
// the fifth marked as the hammer. The slots sit where the paintings have
// their wells, measured on `mission-board` and `reject-track` as cropped by
// the converter.

const MISSION_WELLS = { ratio: "2152 / 419", y: 49.4, x: [10.8, 30.4, 50, 69.6, 89.2], d: 12 };
const REJECT_WELLS = {
  ratio: "2155 / 487",
  y: 51,
  x: [16.2, 32.5, 48.8, 65.2, 83.8],
  d: 12.6,
};

/** A square centred on a well; `grow` lets a marker overlap the well's rim. */
function wellStyle(wells: typeof MISSION_WELLS, i: number, grow = 1): CSSProperties {
  return {
    left: `${wells.x[i]}%`,
    top: `${wells.y}%`,
    width: `${wells.d * grow}%`,
    transform: "translate(-50%, -50%)",
  };
}

export function MissionBoard({
  view,
  current,
}: {
  view: ResistancePlayerView;
  /** The mission being proposed or played, if any. */
  current: number | null;
}) {
  const n = view.playerCount;
  const results = view.record.rounds.flatMap((r) => (r.result ? [r.result] : []));
  const painted = artUrl("mission-board") !== undefined;
  const paintedTrack = artUrl("reject-track") !== undefined;
  return (
    <div className="flex w-full flex-col items-center gap-[min(1rem,2vh)]">
      <div
        className="@container relative w-full rounded-card-md"
        style={{
          aspectRatio: MISSION_WELLS.ratio,
          ...(painted
            ? { backgroundImage: artBg("mission-board"), backgroundSize: "100% 100%" }
            : { background: "rgba(10,12,16,0.55)" }),
        }}
      >
        {[0, 1, 2, 3, 4].map((m) => {
          const res = results.find((r) => r.mission === m);
          const ok = res ? finalSuccess(res) : null;
          const two = failsNeeded(n, m) === 2;
          const now = ok === null && current === m;
          const marker = artUrl(
            ok === null ? "round-marker" : ok ? "result-success" : "result-fail",
          );
          // Fails revealed, or the two a mission needs before it fails.
          const badge = res ? res.fails : two ? 2 : 0;
          const size = teamSizeFor(n, m, view.variants);
          const label = res
            ? `Mission ${m + 1} ${ok ? "succeeded" : "failed"} with ${res.fails} Fail${res.fails === 1 ? "" : "s"}`
            : `Mission ${m + 1}: team of ${size}${two ? ", two Fails to fail" : ""}`;
          return (
            <div
              key={m}
              role="img"
              aria-label={label}
              title={label}
              className={cn(
                "absolute flex aspect-square items-center justify-center rounded-full",
                !painted && "border-2 border-line-strong bg-surface-950/60",
              )}
              style={wellStyle(MISSION_WELLS, m, ok !== null || now ? 1.25 : 1)}
            >
              {(ok !== null || now) && marker && (
                <img src={marker} alt="" className="absolute inset-0 size-full" draggable={false} />
              )}
              {ok === null ? (
                <span
                  className={cn(
                    "relative flex items-center justify-center rounded-full font-display leading-none",
                    "text-[clamp(1rem,7cqw,2rem)]",
                    now && marker
                      ? "size-[62%] bg-[radial-gradient(circle,#e9dcc0_60%,transparent)] text-surface-950"
                      : now
                        ? "text-amber-200"
                        : "text-fg-strong",
                  )}
                >
                  {size}
                </span>
              ) : (
                !marker && <span className="relative text-fg-strong">{ok ? "✓" : "✗"}</span>
              )}
              {badge > 0 && (
                <span
                  className={cn(
                    "absolute -bottom-[42%] lg:-bottom-[22%] whitespace-nowrap rounded-full px-1.5 text-2xs leading-tight font-bold",
                    res ? "bg-rose-800 text-white" : "bg-surface-950/85 text-amber-200",
                  )}
                >
                  {badge}
                  <span className="lg:hidden">✗</span>
                  <span className="max-lg:hidden"> Fail{badge === 1 ? "" : "s"}</span>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div
        role="img"
        aria-label={`${view.rejections} of 5 teams rejected this round`}
        title="Rejected teams this round — the fifth hands the spies the game"
        className="@container relative w-[78%] rounded-card-md"
        style={{
          aspectRatio: REJECT_WELLS.ratio,
          ...(paintedTrack
            ? { backgroundImage: artBg("reject-track"), backgroundSize: "100% 100%" }
            : { background: "rgba(10,12,16,0.45)" }),
        }}
      >
        {[1, 2, 3, 4, 5].map((k) => {
          const filled = k <= view.rejections;
          const marker = filled ? artUrl("reject-marker") : undefined;
          return (
            <span
              key={k}
              className={cn(
                "absolute flex aspect-square items-center justify-center rounded-full text-[clamp(0.6rem,5cqw,1.1rem)] font-bold",
                !marker && filled && "bg-rose-600 text-white",
                !filled && (k === 5 ? "text-orange-300" : "text-fg-secondary"),
              )}
              style={wellStyle(REJECT_WELLS, k - 1, marker ? 1.15 : 1)}
            >
              {marker ? (
                <img src={marker} alt="" className="size-full" draggable={false} />
              ) : (
                <span>{k}</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}
