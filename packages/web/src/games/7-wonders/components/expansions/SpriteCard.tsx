import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../../../lib/cn";
import { type SpriteRef, sheetStyle } from "../../logic/expansion-art";

/**
 * One printed expansion card (a Leader, an Island) from its sheet, at the
 * card's own shape. The printed face carries its name, so nothing is lettered
 * over it; `label` is for screen readers and the tooltip. Hovering shows it
 * large beside itself, as the Age cards do (`CardPreview`).
 */
export default function SpriteCard({
  art,
  label,
  title,
  selected = false,
  dim = false,
  preview = true,
  stamp,
  className,
}: {
  art: SpriteRef | undefined;
  label: string;
  /** Tooltip (what it does); defaults to `label`. */
  title?: string;
  selected?: boolean;
  dim?: boolean;
  /** Show it large on hover. */
  preview?: boolean;
  stamp?: ReactNode;
  className?: string;
}) {
  const aspect = art ? art.sheet.cellW / art.sheet.cellH : 255 / 393;
  const face = (
    <div
      role="img"
      aria-label={label}
      title={title ?? label}
      className={cn(
        "relative w-full select-none overflow-hidden rounded-card-md bg-surface-800 shadow-lg ring-1 ring-black/50 transition-all duration-200",
        selected && "-translate-y-1 ring-4 ring-amber-300 shadow-glow-amber",
        dim && "opacity-45 saturate-50",
        className,
      )}
      style={{ aspectRatio: `${aspect}`, ...(art && sheetStyle(art)) }}
    >
      {!art && (
        <span className="absolute inset-x-1 top-1 truncate text-center font-fantasy text-3xs font-semibold text-fg-strong">
          {label}
        </span>
      )}
      {stamp && (
        <span className="absolute inset-0 z-raised flex items-center justify-center">{stamp}</span>
      )}
    </div>
  );
  return preview && art ? <HoverLarge art={art}>{face}</HoverLarge> : face;
}

const GAP = 12;
/** The long side of the large preview, in px. */
const LONG = 380;

/** The card large beside the wrapped element while hovered (pointer devices). */
function HoverLarge({ art, children }: { art: SpriteRef; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const portrait = art.sheet.cellH >= art.sheet.cellW;
  const w = portrait ? (LONG * art.sheet.cellW) / art.sheet.cellH : LONG;
  const h = portrait ? LONG : (LONG * art.sheet.cellH) / art.sheet.cellW;

  const show = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const roomRight = window.innerWidth - r.right;
    const left = roomRight >= w + GAP * 2 ? r.right + GAP : Math.max(GAP, r.left - w - GAP);
    const top = Math.max(GAP, Math.min(r.top + r.height / 2 - h / 2, window.innerHeight - h - GAP));
    timer.current = setTimeout(() => setPos({ left, top }), 160);
  }, [w, h]);
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setPos(null);
  }, []);
  useEffect(() => hide, [hide]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover-only preview; the card's label carries the same text
    <div ref={ref} onMouseEnter={show} onMouseLeave={hide} className="w-full">
      {children}
      {pos &&
        createPortal(
          <div
            className="pointer-events-none fixed z-tooltip rounded-card-lg shadow-2xl ring-1 ring-black/60"
            style={{ left: pos.left, top: pos.top, width: w, height: h, ...sheetStyle(art) }}
          />,
          document.body,
        )}
    </div>
  );
}
