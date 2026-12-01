import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { ChevronRightIcon } from "../icons";
import { Button } from "../ui/Button";
import { Drawer } from "../ui/Drawer";
import { MicroLabel } from "../ui/Label";
import { Surface } from "../ui/Surface";

// ── The game's options, across the full width ──────────────────────────
//
// One panel holding every option a game offers besides the main choice,
// laid out on a 12-column grid: each option asks for a width (`s` = a
// quarter, `m` = a third, `l` = a half, `full`), options fill rows left to
// right, and the last option in a row stretches to close the gap — so the
// panel always spans the whole width and never leaves a hole. Two columns
// on a small screen, one on a phone.
//
// An option that only applies sometimes stays in place, disabled, with its
// note saying why — the layout never shifts when another option changes.
//
// On a phone the panel is a list instead: one row per option with its label
// and current value (`summary`), and a tap opens a bottom sheet holding the
// option's real control. The list takes the briefing's leftover height and
// shows as many rows as fit it; the rest gather in one last "More options"
// row whose sheet holds their controls together. That is what lets every
// setup screen fit one phone screen, however many options a game has.

export type SetupOptionSpan = "s" | "m" | "l" | "full";

export interface SetupOption {
  id: string;
  label: ReactNode;
  /** How much of the row it asks for. Default `s`. */
  span?: SetupOptionSpan;
  control: ReactNode;
  /** The current value in a few words ("19×19", "Off") — the option's row on a phone. */
  summary: ReactNode;
  /** A short line under the control (a caption, or why it's disabled). */
  note?: ReactNode;
  /** Dims the tile; the control itself must be disabled by the caller. */
  disabled?: boolean;
}

const COLUMNS: Record<SetupOptionSpan, number> = { s: 3, m: 4, l: 6, full: 12 };

/**
 * Each option's final column count: options fill 12-column rows in order,
 * and the last option of each row takes whatever the row has left.
 */
export function packSpans(spans: readonly SetupOptionSpan[]): number[] {
  const out: number[] = [];
  let used = 0;
  let rowStart = 0;
  spans.forEach((span, i) => {
    const want = COLUMNS[span];
    if (used + want > 12) {
      const last = out.length - 1;
      out[last] = (out[last] ?? 0) + (12 - used);
      used = 0;
      rowStart = i;
    }
    out.push(want);
    used += want;
  });
  if (out.length > rowStart) {
    const last = out.length - 1;
    out[last] = (out[last] ?? 0) + (12 - used);
  }
  return out;
}

// Static class names so Tailwind sees every one.
const LG_SPAN: Record<number, string> = {
  1: "lg:col-span-1",
  2: "lg:col-span-2",
  3: "lg:col-span-3",
  4: "lg:col-span-4",
  5: "lg:col-span-5",
  6: "lg:col-span-6",
  7: "lg:col-span-7",
  8: "lg:col-span-8",
  9: "lg:col-span-9",
  10: "lg:col-span-10",
  11: "lg:col-span-11",
  12: "lg:col-span-12",
};

export function SetupOptions({ options }: { options: readonly SetupOption[] }) {
  if (options.length === 0) return null;
  const spans = packSpans(options.map((o) => o.span ?? "s"));
  return (
    <>
      <SetupOptionRows options={options} fit className="sm:hidden" />
      <Surface
        variant="panel"
        padding="lg"
        className="hidden gap-x-6 gap-y-4 sm:grid sm:grid-cols-2 lg:grid-cols-12"
      >
        {options.map((option, i) => (
          <div
            key={option.id}
            className={cn(
              "flex min-w-0 flex-col gap-1.5",
              (option.span === "l" || option.span === "full") && "sm:col-span-2",
              LG_SPAN[spans[i] ?? 3],
              option.disabled && "opacity-60",
            )}
          >
            <MicroLabel className="font-semibold text-fg-secondary">{option.label}</MicroLabel>
            <div className="flex min-w-0 flex-wrap items-center gap-2">{option.control}</div>
            {option.note && <p className="text-xs leading-snug text-fg-muted">{option.note}</p>}
          </div>
        ))}
      </Surface>
    </>
  );
}

/** A phone row's height (`h-11`) plus its divider, in px. */
const ROW_PX = 45;

/**
 * Options as a phone list: label and value per row, the control in a bottom
 * sheet. `SetupOptions` shows it below `sm`; a screen whose big control lives
 * outside the options panel (Sky Team's destination gallery) can use it too.
 *
 * `fit`: the list takes its section's leftover height (the section grows to
 * it, see `SetupSection`) and shows only the rows that fit; the rest go
 * behind a last "More options" row — never fewer than two rows, below that
 * the briefing scrolls.
 */
export function SetupOptionRows({
  options,
  fit = false,
  className,
}: {
  options: readonly SetupOption[];
  fit?: boolean;
  className?: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [capacity, setCapacity] = useState(Number.POSITIVE_INFINITY);
  const boxRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!fit || !box || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const h = box.clientHeight;
      // Hidden (display: none above `sm`): keep every row.
      setCapacity(h > 0 ? Math.max(2, Math.floor((h + 1) / ROW_PX)) : Number.POSITIVE_INFINITY);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit]);

  if (options.length === 0) return null;
  const overflow = options.length > capacity;
  const shown = overflow ? options.slice(0, capacity - 1) : options;
  const rest = overflow ? options.slice(capacity - 1) : [];
  const open = options.find((o) => o.id === openId);

  const list = (
    <Surface variant="panel" padding="none" className="divide-y divide-line-soft">
      {shown.map((option) => (
        <OptionRow
          key={option.id}
          label={option.label}
          summary={option.summary}
          disabled={option.disabled}
          onClick={() => setOpenId(option.id)}
        />
      ))}
      {overflow && (
        <OptionRow
          label="More options"
          summary={`${rest.length} more`}
          onClick={() => setMoreOpen(true)}
        />
      )}
    </Surface>
  );

  return (
    <>
      {fit ? (
        <div
          ref={boxRef}
          data-option-rows-fit=""
          className={cn("flex h-0 min-h-[89px] flex-1 flex-col overflow-hidden", className)}
        >
          {list}
        </div>
      ) : (
        <div className={className}>{list}</div>
      )}
      {open && (
        <Drawer side="bottom" title={open.label} onClose={() => setOpenId(null)}>
          <div className="flex min-w-0 flex-wrap items-center gap-2">{open.control}</div>
          {open.note && <p className="text-sm leading-snug text-fg-muted">{open.note}</p>}
          <DoneButton onClick={() => setOpenId(null)} />
        </Drawer>
      )}
      {moreOpen && overflow && (
        <Drawer side="bottom" title="More options" onClose={() => setMoreOpen(false)}>
          <div className="flex flex-col gap-4">
            {rest.map((option) => (
              <div
                key={option.id}
                className={cn("flex min-w-0 flex-col gap-1.5", option.disabled && "opacity-60")}
              >
                <MicroLabel className="font-semibold text-fg-secondary">{option.label}</MicroLabel>
                <div className="flex min-w-0 flex-wrap items-center gap-2">{option.control}</div>
                {option.note && <p className="text-xs leading-snug text-fg-muted">{option.note}</p>}
              </div>
            ))}
          </div>
          <DoneButton onClick={() => setMoreOpen(false)} />
        </Drawer>
      )}
    </>
  );
}

function OptionRow({
  label,
  summary,
  disabled,
  onClick,
}: {
  label: ReactNode;
  summary: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="plain"
      align="start"
      block
      disabled={disabled}
      onClick={onClick}
      className="h-11 shrink-0 gap-3 rounded-none px-4 text-left"
    >
      <span className="shrink-0 text-sm text-fg-secondary">{label}</span>
      <span className="ml-auto min-w-0 truncate text-right text-sm font-semibold text-fg-strong">
        {summary}
      </span>
      <ChevronRightIcon className="h-4 w-4 shrink-0 text-fg-muted" />
    </Button>
  );
}

function DoneButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="primary" size="lg" block onClick={onClick} className="mt-2">
      Done
    </Button>
  );
}
