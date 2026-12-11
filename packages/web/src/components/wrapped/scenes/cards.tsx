// The story's collectible cards: full-art game cards for a top-N (only first
// place is a holo rare) and the player personality as a legendary card in a
// classic fantasy-TCG frame. Both are dealt face up — no flips.

import { type PointerEvent, type ReactNode, useRef } from "react";
import { cn } from "../../../lib/cn.ts";
import { FocusImg } from "../FocusImg.tsx";
import { type EdgeKey, edgeMaskStyle, useEdgeMask } from "../holo-edges.ts";
import { archetypeSubject } from "../wrapped-art.ts";
import { INTERACTIVE } from "./rules.ts";

/** Pointer position over the card as CSS vars (0–100 %), and a small tilt. */
function useFoil() {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.dataset.live = "true";
    el.style.setProperty("--mx", `${Math.round(x * 100)}%`);
    el.style.setProperty("--my", `${Math.round(y * 100)}%`);
    el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 16}deg) rotateY(${(x - 0.5) * 16}deg)`;
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    delete el.dataset.live;
    el.style.removeProperty("--mx");
    el.style.removeProperty("--my");
    el.style.transform = "";
  };
  return { ref, onPointerMove: move, onPointerLeave: leave, onPointerCancel: leave };
}

/**
 * A full-art card: the picture edge to edge, its place as a big outlined
 * numeral, the name over a dark fade. `holo` makes it the rare: a rainbow
 * foil and a glare that follow the finger (and sweep slowly on their own).
 */
export function FullArtCard({
  picture,
  place,
  label,
  valueLabel,
  holo = false,
  edges,
  small = false,
  className,
}: {
  picture: ReactNode;
  place: number;
  label: string;
  valueLabel?: string;
  holo?: boolean;
  /** The picture's precomputed edge map: the holo foil shines along its lines. */
  edges?: EdgeKey;
  small?: boolean;
  className?: string;
}) {
  const foil = useFoil();
  const edgeMap = useEdgeMask(holo ? edges : undefined);
  return (
    <div
      {...(holo ? { ...foil, ...INTERACTIVE } : {})}
      className={cn("wr-fullart", holo && "wr-holo-card", className)}
    >
      <div className="absolute inset-0 [&_img]:h-full [&_img]:w-full [&_img]:object-cover">
        {picture}
      </div>
      {holo && (
        <>
          <div className="wr-holo" />
          {edgeMap && <div className="wr-holo-edge" style={edgeMaskStyle(edgeMap, "cover")} />}
          <div className="wr-holo-lines" />
        </>
      )}
      {!small && <div className="wr-fullart-fade" />}
      {holo && <div className="wr-glare" />}
      <div className="wr-fullart-frame" />
      <span
        className={cn(
          "wr-rank-foil absolute font-headline leading-none",
          small ? "left-2 top-1.5 text-lg font-medium" : "left-4 top-2 text-6xl font-semibold",
        )}
      >
        {place}
      </span>
      {valueLabel && !small && (
        <span className="absolute right-3.5 top-3.5 rounded-full bg-black/55 px-2.5 py-1 text-3xs font-bold uppercase tracking-label text-[color:var(--wr-gold-hi)] ring-1 ring-[color:var(--wr-gold)]/60">
          {valueLabel}
        </span>
      )}
      {!small && (
        <div className="absolute inset-x-0 bottom-0 px-4 pb-4">
          <div className="font-headline text-xl font-semibold leading-[1.12] tracking-tight text-fg-strong sm:text-2xl">
            {label}
          </div>
        </div>
      )}
    </div>
  );
}

// Two "mana" pips per personality, so each archetype costs something of its own.
const PIPS = ["w", "u", "b", "r", "g"] as const;
function costOf(id: string): string[] {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [PIPS[h % 5], PIPS[(h >>> 3) % 5]];
}

/**
 * The player personality as a legendary creature card, laid out to a real
 * card's proportions (positions in % of the card, type in container units,
 * so it scales as one piece): black border with the collector line in its
 * foot, gold frame, title bar with the cost, the painting, the type line,
 * rules text (the reasons) and flavour text, and the power/toughness box —
 * nights / games.
 */
export function LegendCard({
  id,
  name,
  art,
  reasons,
  flavor,
  power,
  toughness,
  year,
  fallback,
}: {
  id: string;
  name: string;
  art?: string;
  reasons: string[];
  flavor?: string;
  power?: { label: string; value: string };
  toughness?: { label: string; value: string };
  year: number;
  fallback: ReactNode;
}) {
  const subtype = name.replace(/^The\s+/i, "");
  const rules = reasons.slice(0, 3);
  return (
    <div>
      <div className="wr-mtg">
        <div className="wr-mtg-frame" />
        <div className="wr-mtg-bar wr-mtg-title">
          <span className="wr-mtg-name">{name}</span>
          <span className="flex shrink-0 items-center gap-[0.6cqw]">
            <span className="wr-pip wr-pip-c">2</span>
            {costOf(id).map((p, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two pips may share a colour
              <span key={i} className={`wr-pip wr-pip-${p}`} />
            ))}
          </span>
        </div>
        <div className="wr-mtg-art">
          {art ? (
            <FocusImg src={art} subject={archetypeSubject(id)} className="h-full w-full" />
          ) : (
            fallback
          )}
          <div className="wr-mtg-etch" />
        </div>
        <div className="wr-mtg-bar wr-mtg-type">
          <span className="wr-mtg-typeline">Legendary Player — {subtype}</span>
          <span className="wr-set-symbol" aria-hidden="true" />
        </div>
        <div
          className={cn("wr-mtg-text", rules.length + (flavor ? 1 : 0) > 3 && "wr-mtg-text-dense")}
        >
          {rules.map((r) => (
            <p key={r}>{r}.</p>
          ))}
          {flavor && <p className="wr-mtg-flavor">{flavor}</p>}
        </div>
        <div className="wr-mtg-stamp" aria-hidden="true" />
        {power && toughness && (
          <div className="wr-mtg-pt">
            {power.value}/{toughness.value}
          </div>
        )}
        <div className="wr-mtg-foot">
          <div>
            <div>M 0013 &nbsp;BGW</div>
            <div>BGW • EN &nbsp;✎ The Year in the Box</div>
          </div>
          <div className="text-right">
            <div>&nbsp;</div>
            <div>™ &amp; © {year} Board Games Wrapped</div>
          </div>
        </div>
      </div>
      {power && toughness && (
        <div className="mt-3 flex items-center justify-center gap-2 text-2xs text-fg-secondary">
          <span className="wr-mtg-pt-chip">
            {power.value}/{toughness.value}
          </span>
          <span>
            <b className="text-fg-strong">{power.value}</b> {power.label.toLowerCase()} ·{" "}
            <b className="text-fg-strong">{toughness.value}</b> {toughness.label.toLowerCase()}
          </span>
        </div>
      )}
    </div>
  );
}
