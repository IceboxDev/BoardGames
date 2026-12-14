import { NyeStar } from "./CalendarDayCell";
import { NYE_NEW_YEAR, NYE_OLD_YEAR } from "./new-years-eve";

/**
 * The New Year's Eve modal's header ornament: the evening on one line, from
 * the night's start in the old year to midnight and the new one. Wide screens
 * only — on a phone the header has no room beside the close button.
 */
export function NyeTimeline({ start }: { start: string | null }) {
  return (
    <div aria-hidden="true" className="relative mr-4 hidden h-14 w-80 shrink-0 lg:block">
      <span className="absolute top-0 left-0 text-3xs font-semibold tracking-pill text-fg-secondary">
        {NYE_OLD_YEAR}
      </span>
      <span className="nye-timeline-label absolute top-0 right-0 text-3xs font-bold tracking-pill">
        {NYE_NEW_YEAR}
      </span>
      <span className="nye-timeline-track absolute inset-x-0 top-[1.375rem] h-0.5" />
      <span className="nye-timeline-dot absolute top-[1.125rem] left-0 size-2 rounded-full" />
      <NyeStar className="absolute top-[0.8125rem] left-[70%] size-5 -translate-x-1/2" />
      {start && (
        <span className="absolute top-8 left-0 text-xs font-semibold text-fg-strong tabular-nums">
          {start}
        </span>
      )}
      <span className="nye-timeline-label absolute top-8 left-[70%] -translate-x-1/2 text-xs font-bold tabular-nums">
        00:00
      </span>
    </div>
  );
}
