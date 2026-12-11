import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { cn } from "../../lib/cn";
import { CheckIcon, ChevronRightIcon } from "../icons";
import { Button } from "../ui/Button";
import { Drawer } from "../ui/Drawer";
import { MicroLabel } from "../ui/Label";
import { SegmentedControl } from "../ui/SegmentedControl";
import { Select } from "../ui/Select";
import { Surface } from "../ui/Surface";
import { type OptionChoice, packSpans, type SetupOptionSpan } from "./option-logic";

export type { OptionChoice, OptionChoiceItem, SetupOptionSpan } from "./option-logic";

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
//
// A pick among a few values is declared as a `choice` (`optionChoice(…)`)
// rather than a hand-built control, so it looks the same in every game: a
// segmented control (or a select, when long) in the panel; on a phone the
// row itself when it is short ("Words  [English | Deutsch]"), otherwise a
// sheet of big rows, each with its own hint, where one tap picks and closes.
// Every sheet opens with the option's `about` line, so it never shows a lone
// control with nothing to say what it does.

interface SetupOptionBase {
  id: string;
  label: ReactNode;
  /** How much of the row it asks for. Default `s`. */
  span?: SetupOptionSpan;
  /** The current value in a few words ("19×19", "Off") — the option's row on a phone. */
  summary: ReactNode;
  /** One sentence on what the option does — the top of its phone sheet. */
  about?: ReactNode;
  /** A short line under the control (a caption, or why it's disabled). */
  note?: ReactNode;
  /** Dims the tile; the control itself must be disabled by the caller. */
  disabled?: boolean;
}

/**
 * An option is a `choice` (drawn the standard way), a hand-built `control`
 * (a board-size picker, a time-control grid), or both — the control for the
 * panel, the choice for the phone.
 */
export type SetupOption = SetupOptionBase &
  ({ control: ReactNode; choice?: OptionChoice } | { choice: OptionChoice; control?: ReactNode });

const SHORT_LABELS = 18;

/** A choice short enough to sit in its phone row: ≤ 3 values, short names, no hints to read. */
function inlineChoice(choice: OptionChoice | undefined): choice is OptionChoice {
  if (!choice || choice.items.length > 3) return false;
  if (choice.items.some((i) => i.hint !== undefined)) return false;
  return choice.items.reduce((n, i) => n + i.label.length, 0) <= SHORT_LABELS;
}

/** The option's control as the panel and the lobbies show it. */
export function OptionControl({
  option,
  size = "sm",
}: {
  option: SetupOption;
  size?: "sm" | "md";
}) {
  if (option.control !== undefined) return <>{option.control}</>;
  const choice = option.choice;
  if (!choice) return null;
  const long = choice.items.length > 4 || choice.items.reduce((n, i) => n + i.label.length, 0) > 32;
  if (long) {
    return (
      <Select
        size="sm"
        value={String(choice.value)}
        disabled={choice.disabled}
        aria-label={typeof option.label === "string" ? option.label : option.id}
        onChange={(e) => {
          const item = choice.items.find((i) => String(i.value) === e.target.value);
          if (item) choice.onChange(item.value);
        }}
      >
        {choice.items.map((i) => (
          <option key={String(i.value)} value={String(i.value)} disabled={i.disabled}>
            {i.label}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <SegmentedControl
      options={choice.items.map((i) => ({ value: i.value, label: i.label }))}
      value={choice.value}
      onChange={choice.onChange}
      disabled={choice.disabled}
      aria-label={typeof option.label === "string" ? option.label : option.id}
      selectionMode="toggle"
      size={size}
    />
  );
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
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <OptionControl option={option} />
            </div>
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
      {shown.map((option) =>
        inlineChoice(option.choice) && option.control === undefined ? (
          <InlineChoiceRow key={option.id} option={option} choice={option.choice} />
        ) : (
          <OptionRow
            key={option.id}
            label={option.label}
            summary={option.summary}
            disabled={option.disabled}
            onClick={() => setOpenId(option.id)}
          />
        ),
      )}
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
      {open && <OptionSheet option={open} onClose={() => setOpenId(null)} />}
      {moreOpen && overflow && (
        <Drawer side="bottom" title="More options" onClose={() => setMoreOpen(false)}>
          <div className="flex flex-col gap-4">
            {rest.map((option) => (
              <div
                key={option.id}
                className={cn("flex min-w-0 flex-col gap-1.5", option.disabled && "opacity-60")}
              >
                <MicroLabel className="font-semibold text-fg-secondary">{option.label}</MicroLabel>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <OptionControl option={option} size="md" />
                </div>
                {(option.note ?? option.about) && (
                  <p className="text-xs leading-snug text-fg-muted">
                    {option.note ?? option.about}
                  </p>
                )}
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

/** A short choice drawn in its own row: the label, then the values to tap. */
function InlineChoiceRow({ option, choice }: { option: SetupOption; choice: OptionChoice }) {
  return (
    <div
      className={cn("flex h-11 shrink-0 items-center gap-3 px-4", option.disabled && "opacity-60")}
    >
      <span className="shrink-0 text-sm text-fg-secondary">{option.label}</span>
      <SegmentedControl
        options={choice.items.map((i) => ({ value: i.value, label: i.label }))}
        value={choice.value}
        onChange={choice.onChange}
        disabled={choice.disabled || option.disabled}
        aria-label={typeof option.label === "string" ? option.label : option.id}
        selectionMode="toggle"
        size="sm"
        className="ml-auto"
      />
    </div>
  );
}

/**
 * One option's phone sheet: what it does, then either its values as big rows
 * (a tap picks and closes) or its control, centred, with a Done button.
 */
function OptionSheet({ option, onClose }: { option: SetupOption; onClose: () => void }) {
  const choice = option.control === undefined ? option.choice : undefined;
  return (
    <Drawer side="bottom" title={option.label} onClose={onClose}>
      {option.about && <p className="text-sm leading-snug text-fg-secondary">{option.about}</p>}
      {choice ? (
        <div
          role="radiogroup"
          aria-label={typeof option.label === "string" ? option.label : option.id}
          className="flex flex-col gap-2"
        >
          {choice.items.map((item) => {
            const selected = item.value === choice.value;
            return (
              <Button
                key={String(item.value)}
                variant="plain"
                align="start"
                block
                role="radio"
                aria-checked={selected}
                disabled={choice.disabled || item.disabled}
                onClick={() => {
                  choice.onChange(item.value);
                  onClose();
                }}
                className={cn(
                  "min-h-14 gap-3 rounded-card-lg border px-4 py-3 text-left",
                  selected
                    ? "border-accent-400/60 bg-accent-500/15"
                    : "border-line bg-fill-soft hover:bg-fill",
                )}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-base font-semibold text-fg-strong">{item.label}</span>
                  {item.hint && (
                    <span className="text-sm leading-snug text-fg-muted">{item.hint}</span>
                  )}
                </span>
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border",
                    selected
                      ? "border-accent-400 bg-accent-400 text-on-accent"
                      : "border-line-strong",
                  )}
                  aria-hidden
                >
                  {selected && <CheckIcon className="h-3.5 w-3.5" />}
                </span>
              </Button>
            );
          })}
          {/* A note repeats the hints on desktop, where they don't show: skip it here. */}
          {option.note && !choice.items.some((i) => i.hint !== undefined) && (
            <p className="text-sm leading-snug text-fg-muted">{option.note}</p>
          )}
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-wrap items-center justify-center gap-2 py-2">
            <OptionControl option={option} size="md" />
          </div>
          {option.note && <p className="text-sm leading-snug text-fg-muted">{option.note}</p>}
          <DoneButton onClick={onClose} />
        </>
      )}
    </Drawer>
  );
}

function DoneButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="primary" size="lg" block onClick={onClick} className="mt-2">
      Done
    </Button>
  );
}
