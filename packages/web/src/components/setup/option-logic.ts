import type { ReactNode } from "react";

// The setup options' plain logic (no components): the `choice` shape and the
// 12-column packing. The components live in `SetupOptions.tsx`.

export type SetupOptionSpan = "s" | "m" | "l" | "full";

/** One value of a `choice`: its name, and a line saying what it means. */
export interface OptionChoiceItem {
  value: string | number;
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

/** A pick among a few values, drawn the standard way (see the header). Build it with `optionChoice`. */
export interface OptionChoice {
  value: string | number;
  items: readonly OptionChoiceItem[];
  onChange: (value: string | number) => void;
  disabled?: boolean;
}

/** A typed `OptionChoice`: `onChange` gets back exactly the item values given. */
export function optionChoice<T extends string | number>(
  value: T,
  items: readonly (OptionChoiceItem & { value: T })[],
  onChange: (value: T) => void,
  disabled = false,
): OptionChoice {
  return {
    value,
    items,
    disabled,
    onChange: (next) => {
      const item = items.find((i) => i.value === next);
      if (item && !disabled) onChange(item.value);
    },
  };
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
