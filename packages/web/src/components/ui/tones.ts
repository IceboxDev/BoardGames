// ── Tones ────────────────────────────────────────────────────────────────
//
// THE tone vocabulary. Every primitive that takes a color-role prop types it
// from here, so "rose means the same rose everywhere" is a compiler guarantee
// instead of five near-identical unions that drift (ChipTone / SegmentedTone /
// BadgeTone / EyebrowTone were four separate declarations before this file).
//
//   Tone     — the full palette, including display-only hues (purple / orange /
//              cyan) and the no-color "neutral".
//   CoreTone — the interactive subset every stateful control supports
//              (Chip, SegmentedControl, SelectableCard active states).
//
// Naming rule: the no-color member is ALWAYS "neutral" (never "muted",
// "default", or "plain") and the destructive hue is ALWAYS "rose" (variants
// like Button's `danger` are aliases that resolve to it).
//
// The class maps below are the shared *recipes*. Component-specific
// treatments (SelectableCard's hover border, IconButton's ghost text) stay in
// their components — but typed on these unions — so adding a tone here
// surfaces every map that needs the new entry as a compile error.

export type Tone =
  | "accent"
  | "amber"
  | "sky"
  | "emerald"
  | "rose"
  | "purple"
  | "orange"
  | "cyan"
  | "neutral";

export type CoreTone = Extract<Tone, "accent" | "amber" | "sky" | "emerald" | "rose">;

// Soft "bubble" fill — low-opacity tint + light text. Status pills (Badge),
// icon bubbles (EmptyState), achievement bubbles. Color classes are written
// as full literals: Tailwind cannot see a class assembled at runtime.
export const TONE_BUBBLE: Record<Tone, string> = {
  accent: "bg-accent-500/15 text-accent-300",
  amber: "bg-amber-400/20 text-amber-200",
  sky: "bg-sky-400/15 text-sky-200",
  emerald: "bg-emerald-500/15 text-emerald-300",
  rose: "bg-rose-500/15 text-rose-300",
  purple: "bg-purple-500/15 text-purple-300",
  orange: "bg-orange-500/15 text-orange-300",
  cyan: "bg-cyan-500/15 text-cyan-300",
  neutral: "bg-fill text-fg-secondary",
};

// Hairline advisory ring in the tone's hue (Badge `ring`, Chip active ring).
export const TONE_RING: Record<Tone, string> = {
  accent: "ring-1 ring-accent-400/40",
  amber: "ring-1 ring-amber-400/40",
  sky: "ring-1 ring-sky-400/40",
  emerald: "ring-1 ring-emerald-400/40",
  rose: "ring-1 ring-rose-400/40",
  purple: "ring-1 ring-purple-400/40",
  orange: "ring-1 ring-orange-400/40",
  cyan: "ring-1 ring-cyan-400/40",
  neutral: "ring-1 ring-line",
};

// Tinted panel — a static surface raised as a warning or a state (a rail
// card in sudden death): a hairline border and a faint wash in the tone's
// hue, over the panel's own fill. Pair with ink from TONE_TEXT.
export const TONE_PANEL: Record<CoreTone, string> = {
  accent: "border-accent-400/40 bg-accent-500/10",
  amber: "border-amber-400/40 bg-amber-500/10",
  sky: "border-sky-400/40 bg-sky-500/10",
  emerald: "border-emerald-400/40 bg-emerald-500/10",
  rose: "border-rose-400/40 bg-rose-500/10",
};

// Strong emphasis ring — SegmentedControl's `emphasizeActive` switches.
export const TONE_RING_STRONG: Record<CoreTone, string> = {
  accent: "ring-1 ring-accent-400/60",
  amber: "ring-1 ring-amber-300/60",
  sky: "ring-1 ring-sky-300/60",
  emerald: "ring-1 ring-emerald-300/60",
  rose: "ring-1 ring-rose-300/60",
};

// Pressed/selected fill for interactive controls. Chip and SegmentedControl
// previously each declared this map "mirroring" the other and had already
// drifted on accent/amber/sky/emerald; this is the single canonical recipe.
export const TONE_ACTIVE: Record<CoreTone, string> = {
  accent: "bg-accent-500/20 text-accent-100",
  amber: "bg-amber-500/20 text-amber-200",
  sky: "bg-sky-400/20 text-sky-100",
  emerald: "bg-emerald-500/20 text-emerald-100",
  rose: "bg-rose-500/20 text-rose-100",
};

// Selection-style theme hook. Marks an interactive control's selected /
// pressed / active state with the stable `ui-selected` class that
// `select-styles.css` targets when the personalization engine sets
// `data-select-style` on <html>, and pins the tone's -400 shade as
// `--ui-sel` for those effects. With the attribute absent (or "bar",
// today's look) no rule matches and nothing changes — all three classes are
// visually inert on their own.
//
// `relative` hosts the stylesheet's ::after overlay. It lives here, as an
// ordinary utility, rather than as a `position` declaration in that unlayered
// stylesheet: there it would outrank every Tailwind position utility and
// yank self-positioned controls (`sm:absolute` chips) back into flow. As a
// utility a caller's own `absolute` simply wins, and either position anchors
// the overlay.
export const TONE_SELECT_MARKER: Record<CoreTone, string> = {
  accent: "ui-selected relative [--ui-sel:var(--color-accent-400)]",
  amber: "ui-selected relative [--ui-sel:var(--color-amber-400)]",
  sky: "ui-selected relative [--ui-sel:var(--color-sky-400)]",
  emerald: "ui-selected relative [--ui-sel:var(--color-emerald-400)]",
  rose: "ui-selected relative [--ui-sel:var(--color-rose-400)]",
};

// The tone as a raw colour, for a `style` stripe or border (SelectableCard's
// stripe takes a colour, not a class).
export const TONE_COLOR: Record<CoreTone, string> = {
  accent: "var(--color-accent-400)",
  amber: "var(--color-amber-400)",
  sky: "var(--color-sky-400)",
  emerald: "var(--color-emerald-400)",
  rose: "var(--color-rose-400)",
};

// Glow shadow per tone — thin wrapper over the `--shadow-glow-*` tokens.
export const TONE_GLOW: Record<CoreTone | "cyan", string> = {
  accent: "shadow-glow-accent",
  amber: "shadow-glow-amber",
  sky: "shadow-glow-sky",
  emerald: "shadow-glow-emerald",
  rose: "shadow-glow-rose",
  cyan: "shadow-glow-cyan",
};

// Plain colored text per tone — Eyebrow kickers, tinted captions.
export const TONE_TEXT: Record<CoreTone | "neutral", string> = {
  accent: "text-accent-400",
  amber: "text-amber-300",
  sky: "text-sky-300",
  emerald: "text-emerald-300",
  rose: "text-rose-300",
  neutral: "text-fg-muted",
};
