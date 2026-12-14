import type { ProfileWrappedAward } from "@boardgames/core/protocol";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "../../lib/cn";
import { ArrowRightIcon } from "../icons";
import { Drawer } from "../ui/Drawer";
import { useDialogEscape } from "../ui/dialog-a11y";
import { Eyebrow } from "../ui/Label";
import { Surface } from "../ui/Surface";
import { awardToken } from "../wrapped/wrapped-art";

// The member's Board Games Wrapped awards as the painted tokens themselves,
// lying on the profile banner's right and over its lower edge the way the
// avatar does on the left. A tap opens the award: a card under the token on
// wider screens, a bottom sheet on a phone. Up to three tokens lie on the
// banner; more gather behind a "+N" that opens the same detail.

const SHOWN = 3;
/** Matches ProfileHeader's `sm:` step, where the name moves beside the avatar. */
const WIDE_QUERY = "(min-width: 40rem)";

function keyOf(a: ProfileWrappedAward): string {
  return `${a.year}-${a.awardId}`;
}

function TokenFace({ award, className }: { award: ProfileWrappedAward; className?: string }) {
  const src = awardToken(award.awardId);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        draggable={false}
        className={cn("select-none object-contain drop-shadow-lg", className)}
      />
    );
  }
  // No painting yet: a plain disc with the initial, so the award still shows.
  return (
    <span
      className={cn(
        "flex items-center justify-center rounded-full bg-surface-800 font-bold ring-1 ring-line-strong text-fg-primary",
        className,
      )}
    >
      {award.name.charAt(0)}
    </span>
  );
}

function AwardDetail({
  awards,
  selected,
  onSelect,
}: {
  awards: ProfileWrappedAward[];
  selected: ProfileWrappedAward;
  onSelect: (key: string) => void;
}) {
  const ofYear = awards.filter((a) => a.year === selected.year);
  const place = ofYear.indexOf(selected) + 1;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <TokenFace award={selected} className="h-20 w-20 shrink-0" />
        <div className="min-w-0">
          <Eyebrow size="sm">
            Wrapped {selected.year}
            {ofYear.length > 1 && ` · ${place} of ${ofYear.length}`}
          </Eyebrow>
          <p className="mt-0.5 text-lg font-bold leading-tight text-fg-strong">{selected.name}</p>
          {selected.valueLabel && (
            <p className="text-sm text-fg-secondary">{selected.valueLabel}</p>
          )}
          {selected.blurb && <p className="mt-1 text-xs text-fg-muted">{selected.blurb}</p>}
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line-soft pt-3">
        {awards.length > 1 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {awards.map((a) => (
              // biome-ignore lint/correctness/noRestrictedElements: a token is the switch itself
              <button
                key={keyOf(a)}
                type="button"
                onClick={() => onSelect(keyOf(a))}
                aria-label={`${a.name}, ${a.year}`}
                aria-pressed={a === selected}
                className={cn(
                  "rounded-full transition",
                  a === selected ? "ring-2 ring-accent-400" : "opacity-60 hover:opacity-100",
                )}
              >
                <TokenFace award={a} className="h-8 w-8" />
              </button>
            ))}
          </div>
        ) : (
          <span />
        )}
        <Link
          to={`/wrapped/${selected.year}/group`}
          className="flex shrink-0 items-center gap-1 text-xs font-semibold text-accent-300 hover:text-accent-200"
        >
          Every {selected.year} award
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

/** The card under a token on wider screens; portaled so the header's clipping never cuts it. */
function AwardPopover({
  anchor,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  useDialogEscape(onClose);

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.parentElement?.contains(t)) return;
      onClose();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [anchor, onClose]);

  if (!pos) return null;
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Wrapped award"
      className="fixed z-overlay w-80"
      style={{ top: pos.top, right: pos.right }}
    >
      <Surface variant="panel" padding="md" className="shadow-2xl shadow-black/50">
        {children}
      </Surface>
    </div>,
    document.body,
  );
}

export function WrappedAwardTokens({ awards }: { awards: ProfileWrappedAward[] }) {
  const wide = useMediaQuery(WIDE_QUERY);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (awards.length === 0) return null;

  const shown = awards.slice(0, SHOWN);
  const more = awards.length - shown.length;
  const selected = awards.find((a) => keyOf(a) === openKey) ?? null;
  const close = () => setOpenKey(null);
  const toggle = (key: string, el: HTMLElement) => {
    setAnchor(el);
    setOpenKey((k) => (k === key ? null : key));
  };
  const detail = selected && (
    <AwardDetail awards={awards} selected={selected} onSelect={setOpenKey} />
  );

  return (
    <>
      <ul
        aria-label="Board Games Wrapped awards"
        className={cn(
          "absolute right-3 top-14 z-raised-2 flex items-center sm:right-6 sm:top-18",
          shown.length > 2 ? "-space-x-4 sm:-space-x-6" : "gap-2 sm:gap-3",
        )}
      >
        {shown.map((a) => (
          <li key={keyOf(a)}>
            {/* biome-ignore lint/correctness/noRestrictedElements: the token is its own trigger */}
            <button
              type="button"
              onClick={(e) => toggle(keyOf(a), e.currentTarget)}
              aria-label={`${a.name} — Board Games Wrapped ${a.year}`}
              aria-haspopup="dialog"
              aria-expanded={openKey === keyOf(a)}
              className="block rounded-full transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-400"
            >
              <TokenFace award={a} className="h-16 w-16 sm:h-24 sm:w-24" />
            </button>
          </li>
        ))}
        {more > 0 && (
          <li className="pl-5 sm:pl-7">
            {/* biome-ignore lint/correctness/noRestrictedElements: opens the rest of the awards */}
            <button
              type="button"
              onClick={(e) => toggle(keyOf(awards[SHOWN]), e.currentTarget)}
              aria-label={`${more} more Wrapped awards`}
              aria-haspopup="dialog"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-900 text-xs ring-1 ring-line-strong font-bold text-fg-primary shadow-lg hover:bg-surface-800"
            >
              +{more}
            </button>
          </li>
        )}
      </ul>

      {selected &&
        (wide && anchor ? (
          <AwardPopover anchor={anchor} onClose={close}>
            {detail}
          </AwardPopover>
        ) : (
          <Drawer
            side="bottom"
            onClose={close}
            eyebrow="Board Games Wrapped"
            ariaLabel={`${selected.name} — Wrapped award`}
          >
            {detail}
          </Drawer>
        ))}
    </>
  );
}
