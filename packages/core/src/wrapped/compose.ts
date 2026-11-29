// Candidates → a story. Chapters run in a fixed order; inside each, the most
// salient facts make the cut (up to the chapter's cap) and are then told in
// the chapter's own narrative order. A chapter with two or more slides gets
// an opener card. The member's archetype, awards, the group chapter and the
// closing card always come last.

import type { WrappedChapter, WrappedSlide, WrappedStory } from "../protocol/http/wrapped.ts";
import { type Archetype, assignArchetypes } from "./archetype.ts";
import { type AwardWinner, assignAwards, awardDef } from "./awards.ts";
import {
  availabilityFacts,
  type Candidate,
  type FactContext,
  formatNumber,
  introFacts,
  nightFacts,
  onlineFacts,
  performanceFacts,
  playedFacts,
  plural,
  shelfFacts,
  siteFacts,
  voteFacts,
} from "./facts.ts";
import type { WrappedInputs } from "./inputs.ts";
import { computeMetrics, type MemberMetrics, type WrappedMetrics } from "./metrics.ts";
import { formatDay } from "./time.ts";

type ChapterSpec = {
  chapter: WrappedChapter;
  cap: number;
  facts: (ctx: FactContext) => Candidate[];
  opener: { eyebrow: string; headline: string };
};

const CHAPTERS: readonly ChapterSpec[] = [
  { chapter: "intro", cap: 2, facts: introFacts, opener: { eyebrow: "", headline: "" } },
  {
    chapter: "nights",
    cap: 4,
    facts: nightFacts,
    opener: { eyebrow: "Chapter one", headline: "The nights you showed up" },
  },
  {
    chapter: "availability",
    cap: 3,
    facts: availabilityFacts,
    opener: { eyebrow: "Chapter two", headline: "Your calendar, decoded" },
  },
  {
    chapter: "votes",
    cap: 4,
    facts: voteFacts,
    opener: { eyebrow: "Chapter three", headline: "How you voted" },
  },
  {
    chapter: "played",
    cap: 4,
    facts: playedFacts,
    opener: { eyebrow: "Chapter four", headline: "What hit the table" },
  },
  {
    chapter: "performance",
    cap: 4,
    facts: performanceFacts,
    opener: { eyebrow: "Chapter five", headline: "Wins, losses and legends" },
  },
  {
    chapter: "online",
    cap: 3,
    facts: onlineFacts,
    opener: { eyebrow: "Chapter six", headline: "Beyond the table" },
  },
  {
    chapter: "site",
    cap: 3,
    facts: siteFacts,
    opener: { eyebrow: "Chapter seven", headline: "You and the website" },
  },
  {
    chapter: "shelf",
    cap: 3,
    facts: shelfFacts,
    opener: { eyebrow: "Chapter eight", headline: "Your shelf" },
  },
];

/** Below this a fact is not worth a slide however empty its chapter is. */
const MIN_SALIENCE = 15;
/** How many personal facts a story tells at most (intro included). */
export const FACT_BUDGET = 12;
/** At most this many award winners on one awards-board slide (two columns of five). */
const AWARDS_PER_PAGE = 10;
/** A chapter gets an opener card once it tells this many facts. */
export const OPENER_MIN = 4;

/**
 * How the copy names people: first names, unless two people the story could
 * name share one (then the first name and the surname's initial, "Simon G.").
 */
function personNamer(inputs: WrappedInputs): (userId: string) => string {
  const counts = new Map<string, number>();
  const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;
  for (const p of Object.values(inputs.people)) {
    const f = first(p.name).toLowerCase();
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return (userId) => {
    const name = inputs.people[userId]?.name;
    if (!name) return "someone";
    const f = first(name);
    if ((counts.get(f.toLowerCase()) ?? 0) <= 1) return f;
    const last = name.trim().split(/\s+/).slice(1).pop();
    return last ? `${f} ${last[0]}.` : f;
  };
}

export type ComposedMember = {
  story: WrappedStory;
  archetype: Archetype & { reasonList: string[] };
  awards: AwardWinner[];
  /** What the AI verdict is written from: the member's chosen facts in plain words. */
  factLines: string[];
  /** Every personal fact worth a slide, in story order — kept and cut alike. */
  candidates: WrappedSlide[];
  /** The ids the automatic cut keeps (before any admin curation). */
  defaults: string[];
};

/** An admin's hand edits to one member's cards, kept across rebuilds. */
export type WrappedCuration = { added: readonly string[]; removed: readonly string[] };

export type WrappedResult = {
  metrics: WrappedMetrics;
  awards: AwardWinner[];
  members: Record<string, ComposedMember>;
};

function titleResolver(inputs: WrappedInputs): (slug: string) => string {
  const fromMatches = new Map<string, string>();
  for (const m of inputs.matches)
    if (m.slug && !fromMatches.has(m.slug)) fromMatches.set(m.slug, m.title);
  return (slug) => inputs.games[slug]?.title ?? fromMatches.get(slug) ?? slug;
}

function groupSlides(
  inputs: WrappedInputs,
  metrics: WrappedMetrics,
  awards: readonly AwardWinner[],
  mentionGame: (slug: string) => string,
): WrappedSlide[] {
  const g = metrics.group;
  const year = inputs.period.year;
  const slides: WrappedSlide[] = [
    {
      kind: "chapter",
      id: "group-opener",
      chapter: "group",
      eyebrow: "And all of us",
      headline: `The group's ${year}`,
    },
    {
      kind: "stat",
      id: "group-nights",
      chapter: "group",
      eyebrow: "Together",
      headline: `${plural(g.nights, "game night")}, ${plural(g.matches, "game")}, ${plural(g.distinctGames, "different title")}.`,
      body: [
        `${plural(g.attendees, "member")} came to at least one`,
        g.biggestNight && g.biggestNight.people >= 4
          ? `, ${g.biggestNight.people} of us at the biggest`
          : "",
        g.minutes >= 600 ? ` — around ${formatNumber(g.minutes / 60)} hours of play.` : ".",
      ].join(""),
      value: g.nights,
      decimals: 0,
      unit: "nights",
    },
  ];
  if (g.topGames.length >= 2) {
    slides.push({
      kind: "ranking",
      id: "group-top-games",
      chapter: "group",
      eyebrow: "The group's top games",
      headline: `${mentionGame(g.topGames[0].key)} was the game of ${year}.`,
      items: g.topGames.map((t) => ({
        label: mentionGame(t.key),
        value: t.count,
        valueLabel: plural(t.count, "play"),
        slug: t.key,
      })),
    });
  }
  if (g.topVoted && g.topVoted.count >= 3) {
    slides.push({
      kind: "game",
      id: "group-top-voted",
      chapter: "group",
      eyebrow: "Most wanted",
      headline: `${mentionGame(g.topVoted.key)} collected ${plural(g.topVoted.count, "vote")}.`,
      body: `Out of ${formatNumber(g.votes)} votes cast this year.`,
      slug: g.topVoted.key,
      valueLabel: plural(g.topVoted.count, "vote"),
    });
  }
  // The awards fill as few pages as fit, shared out evenly and in pairs (the
  // board is two columns), so no page ends on a lone winner.
  const pages = Math.ceil(awards.length / AWARDS_PER_PAGE);
  const sizes = awardPageSizes(awards.length, pages);
  let from = 0;
  for (let p = 0; p < pages; p++) {
    slides.push({
      kind: "awards-board",
      id: `group-awards-${p + 1}`,
      chapter: "group",
      eyebrow: pages > 1 ? `The ${year} awards · ${p + 1} of ${pages}` : `The ${year} awards`,
      headline: p === 0 ? "And the winners are…" : "And also…",
      winners: awards.slice(from, from + sizes[p]).map((a) => ({ ...a })),
    });
    from += sizes[p];
  }
  return slides;
}

/** `n` winners over `pages` pages: as even as possible, every page but the last a whole number of pairs. */
export function awardPageSizes(n: number, pages: number): number[] {
  const sizes: number[] = [];
  let left = n;
  for (let p = pages; p > 0; p--) {
    let size = Math.ceil(left / p);
    if (p > 1 && size % 2 === 1) size += 1;
    size = Math.min(size, left);
    sizes.push(size);
    left -= size;
  }
  return sizes;
}

function factLine(slide: WrappedSlide): string | null {
  switch (slide.kind) {
    case "chapter":
    case "awards-board":
    case "verdict":
    case "summary":
      return null;
    default:
      return [slide.headline, slide.body].filter(Boolean).join(" ");
  }
}

function summaryTiles(me: MemberMetrics): { label: string; value: string }[] {
  const tiles: { label: string; value: string }[] = [];
  if (me.nightsAttended) tiles.push({ label: "Nights", value: formatNumber(me.nightsAttended) });
  if (me.matches) tiles.push({ label: "Games played", value: formatNumber(me.matches) });
  if (me.wins) tiles.push({ label: "Wins", value: formatNumber(me.wins) });
  if (me.distinctGames)
    tiles.push({ label: "Different games", value: formatNumber(me.distinctGames) });
  if (me.minutesAtTable >= 60) {
    tiles.push({ label: "Hours played", value: formatNumber(me.minutesAtTable / 60) });
  }
  if (me.votes) tiles.push({ label: "Votes cast", value: formatNumber(me.votes) });
  if (me.onlineGames) tiles.push({ label: "Online games", value: formatNumber(me.onlineGames) });
  if (me.activeDays) tiles.push({ label: "Days on the site", value: formatNumber(me.activeDays) });
  return tiles.slice(0, 6);
}

export type ComposeOptions = {
  /** Personal facts per story (default `FACT_BUDGET`); Infinity = no cut. */
  factBudget?: number;
  /** Apply each chapter's cap (default true). */
  chapterCaps?: boolean;
  /** Per member: cards an admin added back or took out. */
  curation?: Readonly<Record<string, WrappedCuration>>;
};

const PERSONAL_CHAPTERS = new Set<string>(CHAPTERS.map((c) => c.chapter));

/** The cards a story tells: the automatic cut, minus what was taken out, plus what was added back. */
export function curatedIds(
  candidates: readonly WrappedSlide[],
  defaults: readonly string[],
  curation?: WrappedCuration,
): Set<string> {
  const known = new Set(candidates.map((c) => c.id));
  const chosen = new Set(defaults.filter((id) => known.has(id)));
  for (const id of curation?.removed ?? []) chosen.delete(id);
  for (const id of curation?.added ?? []) if (known.has(id)) chosen.add(id);
  return chosen;
}

/** The personal part of a story: the chosen cards in story order, chapter openers where due. */
export function personalSlides(
  candidates: readonly WrappedSlide[],
  chosen: ReadonlySet<string>,
): WrappedSlide[] {
  const slides: WrappedSlide[] = [];
  let n = 0;
  const words = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
  for (const spec of CHAPTERS) {
    const mine = candidates.filter((c) => c.chapter === spec.chapter && chosen.has(c.id));
    if (spec.chapter !== "intro" && mine.length >= OPENER_MIN) {
      slides.push({
        kind: "chapter",
        id: `${spec.chapter}-opener`,
        chapter: spec.chapter,
        eyebrow: `Chapter ${words[n] ?? n + 1}`,
        headline: spec.opener.headline,
      });
      n += 1;
    }
    slides.push(...mine.map((c) => structuredClone(c)));
  }
  return slides;
}

/** Re-tell a stored story with a different set of cards (the rest of it unchanged). */
export function curateStory(
  story: WrappedStory,
  candidates: readonly WrappedSlide[],
  chosen: ReadonlySet<string>,
): WrappedStory {
  const rest = story.slides.filter((s) => !PERSONAL_CHAPTERS.has(s.chapter));
  return { ...story, slides: [...personalSlides(candidates, chosen), ...rest] };
}

/** The story's own facts in plain words (what the AI verdict is written from). */
export function storyFactLines(story: WrappedStory): string[] {
  return story.slides
    .filter((s) => s.chapter !== "group")
    .map(factLine)
    .filter((l): l is string => l !== null);
}

export function composeWrapped(inputs: WrappedInputs, options: ComposeOptions = {}): WrappedResult {
  const budget = options.factBudget ?? FACT_BUDGET;
  const capped = options.chapterCaps ?? true;
  const metrics = computeMetrics(inputs);
  const awards = assignAwards(Object.values(metrics.members));
  const titleOf = titleResolver(inputs);
  const nameOf = personNamer(inputs);
  const archetypes = assignArchetypes(Object.values(metrics.members));
  const members: Record<string, ComposedMember> = {};

  for (const member of inputs.members) {
    const me = metrics.members[member.id];
    const people = new Set<string>();
    const games = new Set<string>();
    const mentionPerson = (userId: string) => {
      people.add(userId);
      return nameOf(userId);
    };
    const mentionGame = (slug: string) => {
      games.add(slug);
      return titleOf(slug);
    };
    const ctx: FactContext = { inputs, metrics, me, mentionPerson, mentionGame };

    // Each chapter's best facts (up to its cap), then the story's budget:
    // the least salient go first, but a chapter keeps its best fact.
    // Every fact worth a slide, in the story's narrative order (the pool an
    // admin can add cut cards back from), then the default cut: each
    // chapter's best facts (up to its cap), then the story's budget — the
    // least salient go first, but a chapter keeps its best fact.
    const pool = CHAPTERS.map((spec) =>
      spec
        .facts(ctx)
        .filter((c) => c.salience >= MIN_SALIENCE)
        .sort((a, b) => b.salience - a.salience || a.order - b.order),
    );
    const picked = pool.map((list, ci) => list.slice(0, capped ? CHAPTERS[ci].cap : undefined));
    const droppable = picked
      .flatMap((list, ci) => list.slice(1).map((c) => ({ c, ci })))
      .filter(({ ci }) => CHAPTERS[ci].chapter !== "intro")
      .sort((a, b) => a.c.salience - b.c.salience);
    let total = picked.reduce((n, list) => n + list.length, 0);
    const dropped = new Set<Candidate>();
    for (const { c } of droppable) {
      if (total <= budget) break;
      dropped.add(c);
      total -= 1;
    }
    const candidates = pool.flatMap((list) =>
      [...list].sort((a, b) => a.order - b.order).map((c) => c.slide),
    );
    const defaults = picked.flatMap((list) =>
      list.filter((c) => !dropped.has(c)).map((c) => c.slide.id),
    );
    const curation = options.curation?.[member.id];
    const chosen = curatedIds(candidates, defaults, curation);
    const slides: WrappedSlide[] = personalSlides(candidates, chosen);

    // You: archetype and awards.
    const archetype = archetypes[member.id];
    slides.push({
      kind: "archetype",
      id: "you-archetype",
      chapter: "you",
      eyebrow: "Your player personality",
      headline: `You are ${archetype.name}.`,
      body: archetype.tagline,
      archetypeId: archetype.id,
      name: archetype.name,
      reasons: archetype.reasonList,
    });
    const mine = awards.filter((a) => a.userId === member.id);
    for (const a of mine) {
      slides.push({
        kind: "award",
        id: `you-award-${a.awardId}`,
        chapter: "you",
        eyebrow: `${inputs.period.year} award`,
        headline: a.name,
        body: awardDef(a.awardId)?.blurb,
        awardId: a.awardId,
        name: a.name,
        valueLabel: a.valueLabel,
      });
    }

    const groupPart = groupSlides(inputs, metrics, awards, mentionGame);
    for (const a of awards) mentionPerson(a.userId);
    slides.push(...groupPart);

    slides.push({
      kind: "verdict",
      id: "outro-verdict",
      chapter: "outro",
      eyebrow: "The verdict",
      headline: archetype.name,
      text: archetype.tagline,
    });
    const topGames = me.topGames.slice(0, 3).map((g) => g.key);
    for (const slug of topGames) mentionGame(slug);
    const tiles = summaryTiles(me);
    slides.push({
      kind: "summary",
      id: "outro-summary",
      chapter: "outro",
      eyebrow: `Board Games Wrapped ${inputs.period.year}`,
      headline: member.name,
      tiles: tiles.length
        ? tiles
        : [{ label: "Member since", value: formatDay(me.memberSinceDay) }],
      topGames,
      archetypeName: archetype.name,
      archetypeId: archetype.id,
    });

    const story: WrappedStory = {
      year: inputs.period.year,
      userId: member.id,
      accentHex: member.accentHex,
      slides,
      players: Object.fromEntries(
        [...people, member.id].map((id) => [
          id,
          {
            name: inputs.people[id]?.name ?? (id === member.id ? member.name : "someone"),
            image: inputs.people[id]?.image ?? (id === member.id ? member.image : null),
          },
        ]),
      ),
      games: Object.fromEntries([...games].map((slug) => [slug, { title: titleOf(slug) }])),
    };
    members[member.id] = {
      story,
      archetype,
      awards: mine,
      factLines: storyFactLines(story),
      candidates,
      defaults,
    };
  }
  return { metrics, awards, members };
}

/** Swap the verdict slide's text (the AI's or the admin's line). */
export function withVerdict(story: WrappedStory, text: string | null): WrappedStory {
  if (!text) return story;
  return {
    ...story,
    slides: story.slides.map((s) => (s.kind === "verdict" ? { ...s, text } : s)),
  };
}
