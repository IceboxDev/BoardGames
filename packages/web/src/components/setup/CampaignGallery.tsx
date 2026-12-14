import { type CSSProperties, type ReactNode, useMemo, useState } from "react";
import { cn } from "../../lib/cn";
import { InteractiveCard } from "../ui/InteractiveCard";
import { SearchInput } from "../ui/SearchInput";
import { SegmentedControl } from "../ui/SegmentedControl";
import type { CoreTone } from "../ui/tones";

// ── The campaign gallery ────────────────────────────────────────────────
//
// For a game with many adventures or boxes (D&D's adventures, EXIT's boxes):
// every campaign is one big button with its own painting, the title set
// over the picture, a one-line kind ("One-shot · levels 1–5", "Advanced ·
// 2019") above it and its hook below. A tap opens that campaign — there is
// no pick-then-start step, the tile IS the choice.
//
// A campaign whose painting hasn't been generated yet gets a painted
// stand-in: soft pools of colour in a hue fixed by its id, under a large
// faint initial, so the gallery reads as a set of covers from day one and
// each campaign keeps its colour when its art lands.
//
// Many campaigns (EXIT's ~45 boxes) get a filter row and a search; the
// grid then scrolls with the page. Tiles are one geometry everywhere:
// 16:9, one column on a phone, two on a tablet, three on a laptop, four on
// a wide monitor.

export interface Campaign {
  id: string;
  title: string;
  /** The line above the title: kind, levels, difficulty, year. */
  kicker?: ReactNode;
  /** The hook under the title; two lines at most. */
  blurb?: string;
  /** The painting, if it exists. */
  art?: string | null;
  /** Small tags in the top-right corner ("In progress", "Owned"). */
  tags?: ReadonlyArray<{ label: string; tone: CoreTone }>;
  /** Which filter tab it belongs to (`filters`). */
  filter?: string;
  /** Which shelf it stands on (`groups`). */
  group?: string;
  /** Extra words the search matches (the other language's title…). */
  searchText?: string;
  /** A real disabled button, e.g. not released yet. */
  disabled?: boolean;
}

export interface CampaignGalleryProps {
  campaigns: readonly Campaign[];
  onOpen: (id: string) => void;
  /** Tabs over the gallery; `all` is added in front. */
  filters?: ReadonlyArray<{ value: string; label: string }>;
  /** A search box, for a long list. */
  searchable?: boolean;
  /**
   * Shelves, in order: each campaign stands on the one its `group` names,
   * under a heading with the shelf's label, note and count. Empty shelves
   * are left out. The caller sorts the campaigns within a shelf.
   */
  groups?: ReadonlyArray<{ id: string; label: string; note?: string }>;
  /** Title face: the app's sans, or `fantasy` (Cinzel) for a fantasy game. */
  titleFont?: "display" | "fantasy";
  /** What a campaign is called ("adventure", "box") for the empty result. */
  noun?: string;
}

export function CampaignGallery({
  campaigns,
  onOpen,
  filters,
  searchable = false,
  groups,
  titleFont = "display",
  noun = "campaign",
}: CampaignGalleryProps) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = fold(query.trim());
    return campaigns.filter(
      (c) =>
        (filter === "all" || c.filter === filter) &&
        (!q || fold(`${c.title} ${c.searchText ?? ""}`).includes(q)),
    );
  }, [campaigns, filter, query]);

  const tabs = filters && [
    { value: "all", label: `All ${campaigns.length}` },
    ...filters.map((f) => ({
      value: f.value,
      label: `${f.label} ${campaigns.filter((c) => c.filter === f.value).length}`,
    })),
  ];

  return (
    <div className="flex flex-col gap-3">
      {(tabs || searchable) && (
        <div className="flex flex-wrap items-center gap-2">
          {tabs && (
            <SegmentedControl
              aria-label="Show"
              size="sm"
              options={tabs}
              value={filter}
              onChange={setFilter}
            />
          )}
          {searchable && (
            <SearchInput
              containerClassName="ml-auto w-full sm:w-64"
              placeholder={`Find a ${noun}`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={`Find a ${noun}`}
            />
          )}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-fg-muted">No {noun} matches.</p>
      ) : !groups ? (
        <TileGrid campaigns={shown} onOpen={onOpen} titleFont={titleFont} />
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => {
            const on = shown.filter((c) => c.group === g.id);
            if (on.length === 0) return null;
            return (
              <section key={g.id} aria-label={g.label} className="flex flex-col gap-3">
                <div className="flex items-baseline gap-3">
                  <h3 className="font-semibold text-base text-fg-strong">{g.label}</h3>
                  {g.note && <span className="text-fg-muted text-sm">{g.note}</span>}
                  <span className="h-px flex-1 self-center bg-line" aria-hidden="true" />
                  <span className="text-fg-muted text-xs tabular-nums">{on.length}</span>
                </div>
                <TileGrid campaigns={on} onOpen={onOpen} titleFont={titleFont} />
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TileGrid({
  campaigns,
  onOpen,
  titleFont,
}: {
  campaigns: readonly Campaign[];
  onOpen: (id: string) => void;
  titleFont: "display" | "fantasy";
}) {
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 3xl:grid-cols-4">
      {campaigns.map((c) => (
        <li key={c.id}>
          <CampaignTile campaign={c} onOpen={onOpen} titleFont={titleFont} />
        </li>
      ))}
    </ul>
  );
}

/** One campaign's big button. */
export function CampaignTile({
  campaign: c,
  onOpen,
  titleFont = "display",
}: {
  campaign: Campaign;
  onOpen: (id: string) => void;
  titleFont?: "display" | "fantasy";
}) {
  return (
    <InteractiveCard
      padding="none"
      disabled={c.disabled}
      onClick={() => onOpen(c.id)}
      className={cn(
        "group relative flex aspect-video w-full flex-col justify-end overflow-hidden rounded-card-xl border border-line-soft text-left",
        "shadow-lg shadow-surface-950/40 outline-none transition-[border-color,box-shadow] duration-200 ease-out",
        "hover:border-accent-400/50 hover:shadow-xl focus-visible:ring-2 focus-visible:ring-accent-400",
        "disabled:cursor-not-allowed disabled:opacity-60",
      )}
    >
      {c.art ? (
        <img
          src={c.art}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover brightness-85 saturate-50 transition-[transform,filter] duration-500 ease-out group-hover:scale-[1.04] group-hover:brightness-100 group-hover:saturate-100 group-focus-visible:brightness-100 group-focus-visible:saturate-100 motion-reduce:transition-none"
        />
      ) : (
        <PaintedStandIn id={c.id} title={c.title} />
      )}
      {/* Ink needs a dark floor under it, whatever the painting does. */}
      <div className="absolute inset-0 bg-gradient-to-t from-surface-950 from-15% via-surface-950/75 via-45% to-surface-950/0 to-80%" />
      {c.tags && c.tags.length > 0 && (
        <div className="absolute top-2.5 right-2.5 flex gap-1.5">
          {c.tags.map((t) => (
            <span
              key={t.label}
              className={cn(
                "rounded-full px-2 py-0.5 font-semibold text-2xs tracking-pill uppercase backdrop-blur-sm",
                TAG_TONE[t.tone],
              )}
            >
              {t.label}
            </span>
          ))}
        </div>
      )}
      <div className="relative flex flex-col gap-1 p-4 sm:p-5">
        {c.kicker && (
          <span className="truncate font-semibold text-2xs text-accent-300 tracking-label uppercase">
            {c.kicker}
          </span>
        )}
        <span
          className={cn(
            "line-clamp-2 text-balance font-semibold text-fg-strong text-xl leading-tight drop-shadow-md sm:text-2xl",
            titleFont === "fantasy" && "font-fantasy",
          )}
        >
          {c.title}
        </span>
        {c.blurb && (
          <span className="line-clamp-2 text-fg-secondary text-sm leading-snug">{c.blurb}</span>
        )}
      </div>
    </InteractiveCard>
  );
}

const TAG_TONE: Record<CoreTone, string> = {
  accent: "bg-accent-500/80 text-on-accent",
  amber: "bg-amber-500/85 text-surface-950",
  sky: "bg-sky-500/85 text-surface-950",
  emerald: "bg-emerald-500/85 text-surface-950",
  rose: "bg-rose-500/85 text-white",
};

/**
 * The painting's stand-in: two soft pools of colour over a deep wash, all in
 * one hue fixed by the campaign's id, and its initial set large and faint.
 */
function PaintedStandIn({ id, title }: { id: string; title: string }) {
  const h = hueOf(id);
  const style: CSSProperties = {
    backgroundImage: [
      `radial-gradient(90% 80% at 22% 18%, hsl(${h} 48% 42% / 0.85), transparent 62%)`,
      `radial-gradient(70% 70% at 88% 70%, hsl(${(h + 38) % 360} 42% 30% / 0.8), transparent 65%)`,
      `linear-gradient(155deg, hsl(${h} 32% 20%), hsl(${(h + 20) % 360} 30% 7%))`,
    ].join(","),
  };
  const initial = title.replace(/^(the|a|an|der|die|das)\s+/i, "").charAt(0);
  return (
    <div aria-hidden="true" className="absolute inset-0" style={style}>
      <span className="absolute -top-6 right-3 select-none font-fantasy text-9xl text-fg-strong/10 leading-none">
        {initial}
      </span>
    </div>
  );
}

function hueOf(id: string): number {
  let x = 2166136261;
  for (let i = 0; i < id.length; i++) x = Math.imul(x ^ id.charCodeAt(i), 16777619);
  return (x >>> 0) % 360;
}

/** Case- and accent-free text, so "hutte" finds "Hütte". */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}
