#!/usr/bin/env node
// ── Style guard ───────────────────────────────────────────────────────────
//
// Enforces design-system invariants that Biome can't express. Two tiers:
//
//   STRICT (zero tolerance — fail on any hit):
//     • STACKING — every file uses the named z layers (z-lift / z-raised(-2/-3)
//       for local stacking; z-nav / z-overlay / z-modal / z-tooltip / z-takeover
//       for the portaled ones), never a raw z-10/20/30/40/50 or z-[…]. `z-0`
//       is allowed — it names the bottom, not a layer. index.css owns the
//       stacking order as a single source of truth. This used to fire only in
//       *Modal*/*Overlay* files, which is how a `fixed top-16 z-40` banner one
//       step under the nav slipped through.
//     • CARD ASPECT — a playing card is `aspect-card` (index.css), never a
//       per-game `aspect-[2/3]`.
//     • DANGER COLOR — app chrome (everything under packages/web/src except
//       games/) uses the rose danger tone, never Tailwind red-*. Files where
//       red is a *literal* color (card art, the calendar fire) are allowlisted.
//     • BRIEFING CARD — SelectableCard's `stripe` variant is the briefing
//       card's chrome, used only by components/setup/BriefingCard.tsx. A
//       screen that wants a card in a briefing row uses <BriefingCard> (or
//       <SetupChoiceCards>); a second hand-built stripe card is how the mode
//       cards and the AI cards came out different heights (2026-11-26).
//
//   RATCHET (baseline in scripts/style-baseline.json — fail only on NEW hits):
//     • no-gray-palette      use surface-*/fg-* tokens, not gray/slate/zinc/neutral.
//     • no-raw-indigo        use accent-* tokens, not raw indigo-* (accent IS
//                            indigo-500). The `accent-indigo` accent-color util
//                            is exempt — the util alternation never includes it.
//     • arbitrary-text-size  use the text-2xs/3xs/4xs/5xs/6xs micro scale (or the
//                            standard text-* scale), not text-[Npx] / text-[Nrem].
//     • tailwind-important   no `!`-important class overrides — add a Button/Chip
//                            variant or a shared primitive instead of fighting one.
//     • glow-shadow-literal  use shadow-glow-* tokens, not a hand-rolled
//                            shadow-[0_0_…rgb(…)].
//     • raw-heading-size     use <PageHeader> (a game's pre-game screen: <SetupBriefing>),
//                            not a hand-rolled <h1>/<h2> carrying text-3xl/4xl/5xl.
//     • raw-panel-chrome     use <Surface> (static) / <SelectableCard>
//                            (interactive), not a hand-rolled rounded + border +
//                            fill panel. Any fill counts (surface-*, black/…,
//                            fill*), and the radius may already be a role
//                            (rounded-card-*) — the panel is still hand-rolled.
//     • raw-async-ladder     wrap a React Query result in <QueryBoundary>, not a
//                            hand-rolled `isLoading ?` / `isPending ?` ternary.
//     • raw-form-field       use <Input> inside a <Field>, not a raw <input>
//                            hand-styled with surface chrome (border/bg-surface).
//     • arbitrary-tracking   use the tracking-label/pill/eyebrow tokens (or the
//                            <Eyebrow>/<MicroLabel>/<Badge> primitives), not a
//                            one-off tracking-[0.NNem].
//     • arbitrary-size-cap   use <Modal size=…> and <PageMain width=…>, not a
//                            hand-written max-w-[…]/max-h-[…] escape hatch. Two
//                            competing max-w classes collide in the same CSS
//                            layer and Tailwind's ordering picks the winner.
//                            App-wide: a game's `max-h-[90vh]` dialog is still
//                            a dialog.
//     • stock-tracking       use tracking-label/pill/eyebrow (or <Eyebrow> /
//                            <MicroLabel>), not Tailwind's stock
//                            tracking-wide/wider/widest — the one spelling the
//                            arbitrary-tracking rule could not see, and the
//                            way 77 captions escaped the tokens.
//     • stock-radius         use the radius roles (rounded-card-* / rounded-ui-*,
//                            see radii.ts), not a static rounded-md/lg/xl/2xl/3xl:
//                            a static corner ignores the theme's radius knob.
//     • raw-strong-ink       use text-fg-strong for emphasis ON a surface, not
//                            text-white; text-white is only ink ON a colored
//                            fill (a solid button, a gradient badge).
//     • alpha-white-chrome   use the line-*/fill-* tokens, not border-white/10,
//                            ring-white/10, bg-white/5, …: a color no theme
//                            variable can reach.
//     • raw-error-text       use <ErrorAlert> for an error string, not a loose
//                            rose <p> binding a variable (drops role="alert").
//     • raw-error-box        use <ErrorAlert>, not a hand-drawn rose border+fill
//                            box (rose TEXT is a legit loss/evil-team color).
//     • dnd-raw-hex          (DM tool) use the dnd-* colour tokens, not a raw
//                            `from-[#2a0808]` — two spellings of one crimson had
//                            already drifted apart by a single hex digit.
//     • inline-font-stack    (DM tool) a typeface is a role, so it is a --font-*
//                            token, never an inline `style={{ fontFamily }}`.
//
//   The first five are TOKEN bans (use the design token, not a raw value); the
//   rest are PRIMITIVE-ADOPTION rules (use the shared component, not a
//   hand-rolled equivalent). Each rule may `scope` itself; the three scopes are
//   `inAppShell` (pages + feature components), `inDndTool` (the DM tool, which
//   is an application living under games/), and `inTokenScope` (both). The
//   primitives that DEFINE the chrome — global `components/ui/` and the tool's
//   own `components/ui/` — are exempt, as is the rest of `games/` (board art).
//
//   The baseline pins the per-file count of pre-existing hits: a new file (or a
//   new hit in a pinned file) fails the check; removing hits is always allowed.
//   After removing some, run `node scripts/lint-styles.mjs --update` to ratchet
//   the baseline down. The goal is a shrinking baseline — once a rule reaches
//   zero everywhere, delete its baseline section and it is effectively STRICT.
//
// Runs in `pnpm lint` and the lefthook pre-commit. Exits 1 on any violation.
// `--update` rewrites the baseline from the current tree — but it is DOWN-ONLY:
// it refuses to raise any rule's total (pass `--allow-increase` to override — a
// deliberate, diff-visible act). `--check-baseline [--base=<ref>]` is the CI
// gate: it asserts the committed baseline never grew vs a base ref (default
// origin/master), skipping gracefully when that ref isn't available.

import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const WEB = join(SCRIPT_DIR, "..", "packages", "web", "src");
const BASELINE_PATH = join(SCRIPT_DIR, "style-baseline.json");
const UPDATE = process.argv.includes("--update");
// `--update` is down-only: it refuses to RAISE any rule's total (new violations
// must be fixed, not pinned). `--allow-increase` is the explicit, diff-visible
// escape hatch for the rare deliberate pin.
const ALLOW_INCREASE = process.argv.includes("--allow-increase");
// `--check-baseline [--base=<ref>]` (CI gate): assert the committed baseline is
// at or below a base git ref (default origin/master) for every rule. Skips
// gracefully when the ref isn't available (offline / fresh clone).
const CHECK_BASELINE = process.argv.includes("--check-baseline");

// ── Strict rules ──────────────────────────────────────────────────────────

// Files where `red-*` is a literal color, not a danger/status accent.
const RED_ALLOWLIST = new Set([
  "pages/DeckPreview.tsx", // playing-card suit + card-back art
  "components/offline/CalendarDayCell.tsx", // fire-heat effect (red→orange gradient)
  "components/offline/D20Die.tsx", // crimson d20 facet art (red ramp = gem shading)
]);

const RED_RE =
  /\b(?:text|bg|border|ring|from|via|to|placeholder|divide|shadow|outline|fill|stroke|decoration|accent)-red-\d/;
// Any positive numeric z or bracket z. `z-0` (the bottom) is not a layer.
const STACK_RE = /\bz-(?:[1-9]\d*)\b|\bz-\[/;
const CARD_ASPECT_RE = /aspect-\[2\/3\]/;
const STRIPE_CARD_RE = /variant=["{]+["']?stripe/;
const STRIPE_CARD_HOME = new Set(["components/setup/BriefingCard.tsx"]);

// ── Ratchet rules ─────────────────────────────────────────────────────────

// Color/utility prefixes that take a palette value (used to scope the gray /
// indigo bans to real classes, never bare identifiers).
const UTIL =
  "(?:bg|text|border|ring|divide|from|to|via|placeholder|fill|stroke|outline|decoration)";

// The APP SHELL: the non-game, non-primitive product surface. These are the
// screens a new feature is most likely to be copy-pasted from, so the
// primitive-adoption rules below are enforced here and nowhere else. Outside it
// live (a) `components/ui/` — the primitives that DEFINE the tokens, and
// (b) `games/` — bespoke board art.
//
// ALL of `components/` (except `ui/`) is in scope. The old allowlist of five
// subdirectories left `components/` root, `multiplayer/`, `game/`,
// `tournament/`, `setup/`, and `game-layout/` outside every adoption rule —
// which is exactly where the un-migrated duplicates accumulated (SidePanel's
// hand-rolled Surface, the Lobby's tracked headings, the room-code input).
// Anything that is genuinely display art gets a baseline entry, not a scope
// hole.
const APP_SHELL = /^(?:pages\/|components\/(?!ui\/))/;
const inAppShell = (rel) => APP_SHELL.test(rel);

// The D&D DM tool is inside `games/`, but it is not a board — it is a second
// application with pages, forms, modals, and a palette. It inherited the
// `games/` exemption that was written for `Card.tsx` and `Die.tsx`, and drifted
// accordingly (32 raw hexes, 45 one-off trackings, an inline font stack copied
// into 18 files). It gets the token rules; the rest of `games/` still doesn't.
//
// `components/ui/` inside the tool DEFINES its panel chrome, so it is exempt
// from the chrome-adoption checks the same way the global primitives are.
const DND_TOOL = /^games\/dungeons-and-dragons\//;
const DND_TOOL_PRIMITIVES = /^games\/dungeons-and-dragons\/components\/ui\//;
const inDndTool = (rel) => DND_TOOL.test(rel) && !DND_TOOL_PRIMITIVES.test(rel);

// The Blood on the Clocktower Storyteller companion is the same kind of thing
// — a second application of screens, forms and modals, not a board — and was
// drifting the same way (26 static corners, ~95 raw palette inks) under the
// `games/` exemption. Its `companion/ui/` defines the tool's chrome and is
// exempt like the global primitives.
const BOTC_TOOL = /^games\/blood-on-the-clocktower\/companion\//;
const BOTC_TOOL_PRIMITIVES = /^games\/blood-on-the-clocktower\/companion\/ui\//;
const inBotcTool = (rel) => BOTC_TOOL.test(rel) && !BOTC_TOOL_PRIMITIVES.test(rel);

/** App-shell rules that now also cover the DM tools. */
const inTokenScope = (rel) => inAppShell(rel) || inDndTool(rel) || inBotcTool(rel);

const RATCHET_RULES = [
  {
    name: "no-gray-palette",
    re: new RegExp(`\\b${UTIL}-(?:gray|slate|zinc|neutral)-\\d`, "g"),
    hint: "use surface-*/fg-* tokens, not gray/slate/zinc/neutral",
  },
  {
    name: "no-raw-indigo",
    re: new RegExp(`\\b${UTIL}-indigo-\\d`, "g"),
    hint: "use the accent-* tokens, not raw indigo-* (accent IS indigo)",
  },
  {
    name: "arbitrary-text-size",
    re: /\btext-\[[0-9.]+(?:px|rem)\]/g,
    hint: "use the text-2xs/3xs/4xs micro scale (or the standard text-* scale)",
  },
  {
    name: "tailwind-important",
    // `!` directly before a Tailwind utility. Variant prefixes sit before the
    // `!` (hover:!bg-…) so they aren't matched here. ONLY the value-utility form
    // (`!util-<value>`) is matched — the required trailing `-` means it never
    // collides with JS negations of short identifiers (`!grid`, `!hidden`,
    // `!p.isOut`, `!h`). Bare important display utilities (`!flex`, `!hidden`)
    // are deliberately NOT matched: rare in real code, and indistinguishable
    // from a JS negation at the regex level.
    re: /\!(?:bg|text|border|shadow|ring|rounded|gap|space|divide|w|h|min-w|max-w|min-h|max-h|p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|inset|top|right|bottom|left|z|opacity|leading|tracking|from|to|via|order|col|row|object|overflow|cursor|place|content|aspect|whitespace|font|items|justify|self|grid|flex)-/g,
    hint: "no !important overrides — add a variant to the primitive instead",
  },
  {
    name: "glow-shadow-literal",
    // A hand-rolled glow: a `shadow-[0_0_…]` whose color is an rgb()/rgba()
    // LITERAL. The `\(` is load-bearing — matching the bare substring `rgb`
    // also hit `color-mix(in_srgb, var(--color-accent-500) 60%, transparent)`,
    // i.e. the correctly-tokenized form this rule exists to encourage, which
    // would have pinned theme-driven glows into the baseline as permanent debt.
    re: /shadow-\[0_0_[^\]]*rgba?\(/g,
    hint: "use the shadow-glow-* tokens (or a shadow-<token>/<alpha> color utility)",
  },
  {
    name: "raw-heading-size",
    // A hand-rolled page heading: an <h1>/<h2> whose OWN class string carries a
    // large display size (text-3xl/4xl/5xl). `[^>]*` cannot cross the tag's `>`,
    // so only the heading element's attributes are inspected — a text-4xl on a
    // child or in the body never trips it. The large-title scale is owned by the
    // heading primitives (PageHeader, AuthCard) under components/ui/, which is
    // scoped out; everyone else composes those (a game's screens before play:
    // SetupBriefing, which draws its title with PageHeader).
    re: /<h[12][^>]*\btext-(?:3xl|4xl|5xl)\b/g,
    hint: "use <PageHeader> (a game's pre-game screen: <SetupBriefing>), not a hand-rolled <h1>/<h2> with text-3xl+",
    scope: (rel) => !rel.startsWith("games/") && !rel.startsWith("components/ui/"),
  },
  {
    name: "raw-panel-chrome",
    // A hand-rolled bordered panel: one class string carrying rounded + border +
    // bg-surface together. The negative lookahead lets genuinely-interactive
    // surfaces through (hover:/focus:/cursor-/group-hover:) — those are
    // <SelectableCard> / inputs / link-cards, not a static <Surface>. The
    // chrome-OWNING primitives (Surface, Modal, SegmentedControl, AuthCard, …)
    // live under components/ui/ and games/ is exempt; both are scoped out.
    // Double-quoted class strings only — the static-panel norm; dynamic
    // template-literal chrome is rare and almost always interactive.
    re: /"(?=[^"]*\brounded-(?:card-)?(?:md|lg|xl|2xl|3xl|full)\b)(?=[^"]*\bborder\b)(?=[^"]*\bbg-(?:surface-\d|black\/|fill\b|fill-))(?![^"]*(?:hover:|focus:|focus-visible:|cursor-|group-hover:))[^"]*"/g,
    hint: "use <Surface> for a static panel (or <SelectableCard> if interactive), not a hand-rolled rounded+border+fill chain",
    scope: (rel) => !rel.startsWith("games/") && !rel.startsWith("components/ui/"),
  },
  {
    name: "raw-async-ladder",
    // A hand-rolled async ladder: an `isLoading ?` / `isPending ?` ternary in app
    // chrome. <QueryBoundary> renders loading/error/empty/data uniformly — a raw
    // ternary on the query flag re-invents it and usually drops the error branch.
    // Scoped to pages/ + components/ feature code; the async primitives live under
    // components/ui/ (excluded) and games/ run their own server-driven loop.
    re: /\b(?:isLoading|isPending)\s*\?/g,
    hint: "wrap the query in <QueryBoundary>, don't hand-roll an isLoading/isPending ternary",
    scope: (rel) =>
      (rel.startsWith("pages/") || rel.startsWith("components/")) &&
      !rel.startsWith("components/ui/"),
  },
  {
    name: "raw-form-field",
    // A hand-styled text input bypassing the <Input>/<Field> primitives: a raw
    // <input> whose OWN tag carries surface chrome (bg-surface). `[^<]*?` spans
    // the opening tag (which contains no `<`) up to the chrome class — this
    // tolerates `>` inside inline handlers (`onChange={(e) => …}`) yet never
    // crosses into a sibling element. The primitives that DEFINE input chrome
    // (Input, Checkbox, Radio) live under components/ui/, and games/ run bespoke
    // controls — both scoped out. A truly one-off display input (e.g. an
    // oversized room-code field) is pinned in the baseline, not forced.
    re: /<input\b[^<]*?\bbg-surface-\d/g,
    hint: "use <Input> inside a <Field>, not a hand-styled raw <input>",
    scope: (rel) => !rel.startsWith("games/") && !rel.startsWith("components/ui/"),
  },
  {
    name: "arbitrary-tracking",
    // A one-off letter-spacing. The app shell had drifted to nine distinct
    // values for three visual roles; `tracking-label` / `tracking-pill` /
    // `tracking-eyebrow` (index.css) are the roles. Matches the `sm:` etc.
    // variant forms too, since `sm:tracking-[0.18em]` is the same one-off.
    re: /\btracking-\[[^\]]+\]/g,
    hint: "use tracking-label/pill/eyebrow (or <Eyebrow>/<MicroLabel>/<Badge>), not a one-off tracking-[…]",
    scope: inTokenScope,
  },
  {
    name: "arbitrary-size-cap",
    // A hand-written width/height cap. `Modal size=…` and `PageMain width=…`
    // own dialog and page sizing; an arbitrary `max-w-[…]` here both re-invents
    // the scale AND risks silently losing to a primitive's own `max-w-*`, since
    // the two land in the same CSS layer and Tailwind's generated order — not
    // the class string's order — decides which wins.
    re: /\b(?:max-w|max-h)-\[[^\]]+\]/g,
    hint: "use <Modal size=…> / <PageMain width=…> (or a --container-* token), not a hand-written max-w-[…] / max-h-[…]",
    // App-wide: the primitives that own sizing live under components/ui/.
    scope: (rel) => !rel.startsWith("components/ui/"),
  },
  {
    name: "stock-tracking",
    // Tailwind's own letter-spacing steps, which `arbitrary-tracking` could not
    // see: one caption role, spelled at 0.025/0.05/0.1em instead of the three
    // tokens. Everywhere — game boards included — since the tokens are the
    // only sanctioned spellings.
    re: /\btracking-(?:wide|wider|widest)\b/g,
    hint: "use tracking-label / tracking-pill / tracking-eyebrow (or <Eyebrow> / <MicroLabel>), not the stock tracking-wide/wider/widest",
  },
  {
    name: "stock-radius",
    // A static corner. The theme's radius knobs (`--radius-card-scale` /
    // `--radius-ui-scale`) reach only the role utilities in index.css, so a
    // bare rounded-lg is a corner the user's appearance settings cannot touch.
    // `rounded-full` stays literal (a pill is a pill), and the smaller
    // `rounded`/`rounded-sm` steps are decoration, not chrome.
    re: /\brounded-(?:md|lg|xl|2xl|3xl)\b/g,
    hint: "use a radius role (rounded-card-md…3xl for panels/thumbs, rounded-ui-md/lg for controls; see components/ui/radii.ts), not a static rounded-*",
    scope: inTokenScope,
  },
  {
    name: "raw-strong-ink",
    // `text-white` in a class string that paints NO colored fill: that is ink
    // on the surface, i.e. the `fg-strong` token. The negative lookahead lets
    // ink on a fill through (a solid button, a gradient badge, a black HUD).
    re: /"(?![^"\n]*\b(?:hover:|group-hover:|active:)?(?:bg|from|via|to)-(?:accent|amber|sky|emerald|rose|purple|orange|cyan|neon|red|green|yellow|blue|indigo|violet|fuchsia|pink|teal|lime|stone|black|white|dnd-(?:ember|blood)|warn|ok|heat|sealed|\[))[^"\n]*\btext-white\b[^"\n]*"/g,
    hint: "use text-fg-strong for emphasis on a surface; text-white is only for ink ON a colored fill",
    scope: inTokenScope,
  },
  {
    name: "alpha-white-chrome",
    // A hairline or fill spelled as a white alpha — a color no theme variable
    // reaches. The line-*/fill-* tokens are the same values at the stock ramp.
    re: /\b(?:border|ring|divide|bg)-white\/(?:\[[^\]]+\]|\d+)/g,
    hint: "use border-line(-soft/-strong), ring-line, divide-line, bg-fill(-soft/-strong), not a white alpha",
  },
  {
    name: "raw-error-text",
    // A loose rose paragraph binding a variable — an error string rendered
    // without <ErrorAlert>'s box and role="alert". The `{` keeps static rose
    // prose (a loss line, a warning sentence) out of it.
    re: /<p[^>]*className="[^"]*\btext-rose-(?:300|400)\b[^"]*"[^>]*>\s*\{/g,
    hint: "use <ErrorAlert message={…}> — it owns the rose geometry, the tone, and role=alert",
    scope: inTokenScope,
  },
  {
    name: "raw-error-box",
    // A hand-rolled <ErrorAlert>: one class string carrying BOTH a rose border
    // and a rose fill — that pairing is ErrorAlert's chrome and nothing else's.
    // Deliberately NOT keyed on `text-rose-*` alone: in this app rose is also
    // the semantic color for a loss ("5L", "Loss") and the evil team ("Spies
    // 3"), so a text-only match is all false positives. The real defect is
    // re-drawing the BOX (CalendarSyncModal drifted to rounded-md/px-3/text-xs
    // against the primitive's rounded-lg/px-4/text-sm) and thereby dropping
    // `role="alert"`.
    //
    // The signature is all three of: a radius, a full `border`, and a rose-500
    // FILL. That excludes a destructive-zone banner (`border-t` + `bg-rose-950`,
    // UserRow) and a rose-outlined input (`border-rose-500/30` + bg-surface),
    // neither of which is an alert.
    re: /"(?=[^"]*\brounded-)(?=[^"]*\bborder\b)(?=[^"]*\bborder-rose-\d)(?=[^"]*\bbg-rose-500\/)[^"]*"/g,
    hint: "use <ErrorAlert> — it owns the rose geometry, the tone, and role=alert",
    scope: inTokenScope,
  },
  {
    name: "dnd-raw-hex",
    // A raw crimson literal in the DM tool. The palette is tokenised
    // (`--color-dnd-ink/-ash/-blood/-rest/-arcane/-ember*`); a `from-[#2a0808]`
    // both re-mixes a token by hand and invites the near-miss that already
    // happened (`#3a0a0a` vs `#3b0a0a`, one digit apart, same intent).
    re: /\b(?:from|via|to|bg|text|border|ring)-\[#[0-9a-fA-F]{6}\]/g,
    hint: "use the dnd-ink/ash/blood/rest/arcane/ember colour tokens, not a raw hex",
    scope: inDndTool,
  },
  {
    name: "inline-font-stack",
    // `const SERIF = { fontFamily: "ui-serif, Georgia, serif" }` lived in 18
    // files and was applied inline 90 times. A typeface is a role, so it is a
    // theme token (`--font-serif-body` → `font-serif-body`), never an inline
    // style: inline styles cannot be themed, cannot be responsive, and cannot
    // be found by a class-name grep.
    re: /fontFamily:\s*["'`]/g,
    hint: "use a font-* utility backed by a --font-* theme token, not an inline fontFamily",
    scope: inDndTool,
  },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else if (/\.(tsx|ts)$/.test(name) && !/\.test\./.test(name)) {
      yield full;
    }
  }
}

function countMatches(text, re) {
  const m = text.match(re);
  return m ? m.length : 0;
}

// Sum every rule's per-file counts → { rule: total }. The down-only checks let
// a rule's total shrink but never grow.
function ruleTotals(bl) {
  const totals = {};
  for (const [rule, files] of Object.entries(bl)) {
    totals[rule] = Object.values(files).reduce((a, n) => a + n, 0);
  }
  return totals;
}

const existing = existsSync(BASELINE_PATH)
  ? JSON.parse(readFileSync(BASELINE_PATH, "utf8"))
  : {};

// `--check-baseline`: assert the committed baseline is at or below a base git
// ref for every rule — the gate that stops the baseline being ratcheted UP.
// Skips (passes) when the ref isn't fetched, so it never breaks offline work.
if (CHECK_BASELINE) {
  const baseArg = process.argv.find((a) => a.startsWith("--base="));
  const ref = baseArg
    ? baseArg.slice("--base=".length)
    : process.env.STYLE_BASELINE_BASE || "origin/master";
  let refJson;
  try {
    refJson = execSync(`git show ${ref}:scripts/style-baseline.json`, {
      encoding: "utf8",
      stdio: ["pipe", "pipe", "ignore"],
    });
  } catch {
    console.log(`✓ style-guard: baseline check skipped — ${ref}:scripts/style-baseline.json unavailable`);
    process.exit(0);
  }
  const before = ruleTotals(JSON.parse(refJson));
  const after = ruleTotals(existing);
  const grown = Object.keys(after)
    // A rule absent from the base ref is newly introduced in this change — its
    // seed baseline is reviewed as an ordinary diff, so 0→N is not "growth" here.
    // Only an EXISTING rule that grew is a down-only violation.
    .filter((rule) => before[rule] !== undefined && (after[rule] ?? 0) > before[rule])
    .map((rule) => `    ${rule}: ${before[rule]} → ${after[rule]}`);
  if (grown.length > 0) {
    console.error(`\n✖ style-guard: baseline grew vs ${ref} — it must be down-only\n`);
    console.error(grown.join("\n"));
    console.error("\n  New violations must be fixed, not pinned. A deliberate pin is a reviewable");
    console.error("  baseline increase — get it approved rather than letting it slip in.\n");
    process.exit(1);
  }
  console.log(`✓ style-guard: baseline is at or below ${ref} for every rule`);
  process.exit(0);
}

const baseline = UPDATE ? {} : existing;

const strictViolations = [];
const ratchetViolations = [];
const nextBaseline = {};
for (const rule of RATCHET_RULES) nextBaseline[rule.name] = {};

for (const file of walk(WEB)) {
  const rel = relative(WEB, file).split("\\").join("/");
  const isGame = rel.startsWith("games/");
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");

  // Strict rules — per line. Comment lines are skipped so prose that MENTIONS
  // a banned class ("used to be z-40") never trips a strict rule.
  lines.forEach((line, i) => {
    if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) return;
    if (STACK_RE.test(line)) {
      strictViolations.push({ rel, line: i + 1, rule: "stacking", text: line.trim() });
    }
    if (CARD_ASPECT_RE.test(line)) {
      strictViolations.push({ rel, line: i + 1, rule: "card-aspect", text: line.trim() });
    }
    if (!STRIPE_CARD_HOME.has(rel) && STRIPE_CARD_RE.test(line)) {
      strictViolations.push({ rel, line: i + 1, rule: "briefing-card", text: line.trim() });
    }
    if (!isGame && !RED_ALLOWLIST.has(rel) && RED_RE.test(line)) {
      strictViolations.push({ rel, line: i + 1, rule: "red", text: line.trim() });
    }
  });

  // Ratchet rules — per file count vs baseline. A rule may `scope` itself to a
  // subset of files (app chrome only); scoped-out files are neither checked nor
  // baselined for that rule.
  for (const rule of RATCHET_RULES) {
    if (rule.scope && !rule.scope(rel)) continue;
    const count = countMatches(text, rule.re);
    if (count > 0) nextBaseline[rule.name][rel] = count;
    if (UPDATE) continue;
    const allowed = baseline[rule.name]?.[rel] ?? 0;
    if (count > allowed) {
      ratchetViolations.push({ rel, rule: rule.name, hint: rule.hint, count, allowed });
    }
  }
}

if (UPDATE) {
  // Drop empty rule sections for tidiness.
  for (const name of Object.keys(nextBaseline)) {
    if (Object.keys(nextBaseline[name]).length === 0) delete nextBaseline[name];
  }
  // Down-only: refuse to raise any rule's total without an explicit opt-in, so
  // `--update` can never silently pin new violations.
  const before = ruleTotals(existing);
  const after = ruleTotals(nextBaseline);
  const grown = Object.keys(after)
    .filter((rule) => (after[rule] ?? 0) > (before[rule] ?? 0))
    .map((rule) => `    ${rule}: ${before[rule] ?? 0} → ${after[rule]}`);
  if (grown.length > 0 && !ALLOW_INCREASE) {
    console.error("\n✖ style-guard --update: refusing to RAISE the baseline (it is down-only)\n");
    console.error(grown.join("\n"));
    console.error("\n  Fix the new violation(s) instead of pinning them. If a pin is truly");
    console.error("  unavoidable, re-run with --allow-increase (shows up as a baseline diff).\n");
    process.exit(1);
  }
  writeFileSync(BASELINE_PATH, `${JSON.stringify(nextBaseline, null, 2)}\n`);
  const total = Object.values(nextBaseline).reduce(
    (a, files) => a + Object.values(files).reduce((b, n) => b + n, 0),
    0,
  );
  const note = grown.length > 0 ? " — baseline RAISED via --allow-increase" : "";
  console.log(
    `✓ style-guard: baseline written (${total} pinned hit(s) across ${Object.keys(nextBaseline).length} rule(s))${note}`,
  );
}

let failed = false;

if (strictViolations.length > 0) {
  failed = true;
  console.error(`\n✖ style-guard: ${strictViolations.length} strict violation(s)\n`);
  for (const v of strictViolations) {
    const hint =
      v.rule === "stacking"
        ? "use the named z layers: z-lift / z-raised(-2/-3) locally, z-nav / z-overlay / z-modal / z-tooltip / z-takeover above (index.css owns the order)"
        : v.rule === "card-aspect"
          ? "use aspect-card (index.css) — a playing card's ratio is one token"
          : v.rule === "briefing-card"
            ? "use <BriefingCard> / <SetupChoiceCards> (components/setup) — the stripe card has one home, so every briefing row keeps one geometry"
            : "use the rose danger tone, not Tailwind red-* (allowlist literal-red files in scripts/lint-styles.mjs)";
    console.error(`  ${v.rel}:${v.line}  [${v.rule}] ${hint}`);
    console.error(`    ${v.text}`);
  }
}

if (ratchetViolations.length > 0) {
  failed = true;
  console.error(`\n✖ style-guard: ${ratchetViolations.length} new design-token violation(s)\n`);
  for (const v of ratchetViolations) {
    const delta = v.allowed > 0 ? ` (${v.count} > baseline ${v.allowed})` : " (new file)";
    console.error(`  ${v.rel}  [${v.rule}]${delta} — ${v.hint}`);
  }
  console.error(
    "\n  Fix the new hit(s). If you instead REMOVED hits and the baseline is stale,",
  );
  console.error("  run `node scripts/lint-styles.mjs --update` to ratchet the baseline down.\n");
}

if (failed) process.exit(1);

if (!UPDATE) console.log("✓ style-guard: no violations (strict rules clean, ratchet rules at/below baseline)");
