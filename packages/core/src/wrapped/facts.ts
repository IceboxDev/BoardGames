// Metrics → candidate slides. Each candidate carries a salience (how worth
// telling it is for THIS member); `compose.ts` picks the best per chapter.
//
// Copy rules: second person, warm, never mocking. A rank is printed only when
// it flatters (top 3, or the top quarter of a big enough field). A number that
// is zero or too thin to mean anything makes no candidate at all.

import { SKILL_TRAITS } from "../protocol/http/skills.ts";
import type {
  WrappedChapter,
  WrappedRank,
  WrappedRun,
  WrappedSlide,
} from "../protocol/http/wrapped.ts";
import type { WrappedInputs } from "./inputs.ts";
import type { MemberMetrics, RunWindow, WrappedMetrics } from "./metrics.ts";
import {
  addDays,
  formatDay,
  hashString,
  MONTHS,
  MONTHS_SHORT,
  WEEKDAYS,
  WEEKDAYS_SHORT,
} from "./time.ts";

export type Candidate = {
  slide: WrappedSlide;
  /** 0–100: how much this fact is worth a slide for this member. */
  salience: number;
  /** Ordering inside the chapter (narrative flow), low first. */
  order: number;
};

export type FactContext = {
  inputs: WrappedInputs;
  metrics: WrappedMetrics;
  me: MemberMetrics;
  /** Names any slide refers to (filled as facts mention people / games). */
  mentionPerson: (userId: string) => string;
  mentionGame: (slug: string) => string;
};

// ── Formatting ─────────────────────────────────────────────────────────

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-GB");
}

export function percent(x: number): number {
  return Math.round(x * 100);
}

/** "a" or "an" before a small number as it is read aloud (an 8, an 11, an 18, an 80…). */
export function aOrAn(n: number): string {
  const r = Math.round(n);
  return r === 11 || r === 18 || String(r).startsWith("8") ? "an" : "a";
}

function hoursLabel(minutes: number): string {
  if (minutes < 60) return plural(Math.round(minutes), "minute");
  if (minutes < 60 * 48) return plural(Math.round(minutes / 60), "hour");
  return plural(Math.round(minutes / 1440), "day");
}

/** Pick a copy variant, stable per member and fact. */
function variant<T>(ctx: FactContext, id: string, options: readonly T[]): T {
  return options[hashString(`${ctx.me.userId}:${id}`) % options.length];
}

// ── Ranks ──────────────────────────────────────────────────────────────

/**
 * The member's place among everyone with a non-null, positive value. Shown
 * only when it flatters: top 3 of 4+, or the top quarter of 12+.
 */
export function flatteringRank(
  ctx: FactContext,
  value: (m: MemberMetrics) => number | null,
  higherIsBetter = true,
): WrappedRank | undefined {
  const mine = value(ctx.me);
  if (mine === null || mine <= 0) return undefined;
  const field = Object.values(ctx.metrics.members)
    .map(value)
    .filter((v): v is number => v !== null && v > 0);
  if (field.length < 4) return undefined;
  const better = field.filter((v) => (higherIsBetter ? v > mine : v < mine)).length;
  const place = better + 1;
  if (place <= 3 || (field.length >= 12 && place <= Math.ceil(field.length / 4))) {
    // 2nd and 3rd name who was ahead — the first question a "#2" raises.
    let behind: string | undefined;
    if (place === 2 || place === 3) {
      const ahead = Object.values(ctx.metrics.members)
        .filter((m) => {
          const v = value(m);
          return v !== null && v > 0 && (higherIsBetter ? v > mine : v < mine);
        })
        .map((m) => ctx.mentionPerson(m.userId));
      behind = ahead.join(" and ");
    }
    return behind ? { place, of: field.length, behind } : { place, of: field.length };
  }
  return undefined;
}

/** A rank boosts salience: 1st = +30, 2nd = +20, 3rd = +12. */
function rankBoost(rank: WrappedRank | undefined): number {
  if (!rank) return 0;
  return rank.place === 1 ? 30 : rank.place === 2 ? 20 : rank.place === 3 ? 12 : 6;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function rankLine(rank: WrappedRank | undefined, what: string): string | undefined {
  if (!rank) return undefined;
  return rank.place === 1
    ? `Nobody in the group had more ${what}.`
    : `${ordinal(rank.place)} in the group for ${what}, out of ${rank.of}.`;
}

/**
 * What a stretch away cost them: the group nights that went ahead without
 * them (never made to sound fine — the point is that they come back), or,
 * when none fell in it, one of `quiet`.
 */
function missedLine(
  ctx: FactContext,
  gap: { from: string; to: string },
  quiet: readonly [string, string],
): string {
  const came = new Set(ctx.me.attendedNights);
  const missed = ctx.inputs.nights.filter((n) => {
    const day = n.dateKey.slice(0, 10);
    return !n.private && !came.has(n.dateKey) && day >= gap.from && day <= gap.to;
  }).length;
  if (missed === 0) return variant(ctx, `missed-${gap.from}`, [...quiet]);
  return missed === 1
    ? "A game night went ahead without you. It had a gap the shape of you."
    : `${plural(missed, "game night")} went ahead without you. Every one of them had a gap the shape of you.`;
}

// ── Builders ───────────────────────────────────────────────────────────

type SlideDraft = WrappedSlide extends infer S
  ? S extends WrappedSlide
    ? Omit<S, "chapter">
    : never
  : never;
type Draft = Omit<Candidate, "slide"> & { slide: SlideDraft };

function chapterOf(chapter: WrappedChapter, drafts: (Draft | null)[]): Candidate[] {
  return drafts
    .filter((d): d is Draft => d !== null)
    .map((d) => ({ ...d, slide: { ...d.slide, chapter } as WrappedSlide }));
}

function chart(
  items: readonly number[],
  labels: readonly string[],
  unit: string,
): { label: string; value: number; valueLabel: string }[] {
  return items.map((value, i) => ({ label: labels[i], value, valueLabel: plural(value, unit) }));
}

function argmax(values: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

function trimmedMonths(values: readonly number[]): { values: number[]; labels: string[] } {
  let first = values.findIndex((v) => v > 0);
  let last = values.length - 1 - [...values].reverse().findIndex((v) => v > 0);
  if (first === -1) {
    first = 0;
    last = 0;
  }
  return {
    values: values.slice(first, last + 1),
    labels: MONTHS_SHORT.slice(first, last + 1),
  };
}

/** A host's home reads "Ann's place" with the copy's own naming; venues read as written. */
function placeLabel(ctx: FactContext, place: { key: string; label: string }): string {
  if (!place.key.startsWith("host:")) return place.label;
  const host = place.key.slice(5);
  return host === ctx.me.userId ? "Your place" : `${ctx.mentionPerson(host)}'s place`;
}

// ── Intro ──────────────────────────────────────────────────────────────

export function introFacts(ctx: FactContext): Candidate[] {
  const { me, inputs } = ctx;
  const year = inputs.period.year;
  const newMember = me.memberSinceDay >= inputs.period.start;
  return chapterOf("intro", [
    {
      salience: 100,
      order: 0,
      slide: {
        kind: "stat",
        id: "intro-headline",
        eyebrow: `Your ${year}`,
        headline:
          me.nightsAttended > 0
            ? `${plural(me.nightsAttended, "night")}. ${plural(me.matches, "game")}. ${hoursLabel(me.minutesAtTable)} at the table.`
            : `${plural(me.matches, "game")} and ${plural(me.activeDays, "day")} on the site.`,
        body: newMember
          ? `You joined us on ${formatDay(me.memberSinceDay)} — and look what you did with it.`
          : "Here's the year you had with us, told by the numbers.",
        value: Math.round(me.minutesAtTable / 60),
        decimals: 0,
        unit: "hours played",
      },
    },
    me.firstNight
      ? {
          salience: 40,
          order: 1,
          slide: {
            kind: "stat",
            id: "intro-first-night",
            eyebrow: "Where it started",
            headline: `Your first night of ${year} was ${formatDay(me.firstNight)}.`,
            body:
              me.lastNight && me.lastNight !== me.firstNight
                ? `Your last one so far: ${formatDay(me.lastNight)}.`
                : undefined,
            value: me.nightsAttended,
            decimals: 0,
            unit: me.nightsAttended === 1 ? "night" : "nights",
          },
        }
      : null,
  ]);
}

// ── Nights ─────────────────────────────────────────────────────────────

export function nightFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  if (me.nightsHeld === 0) return [];
  const attendRank = flatteringRank(ctx, (m) => m.nightsAttended);
  const out: (Draft | null)[] = [];

  if (me.nightsAttended > 0) {
    out.push({
      salience: 70 + rankBoost(attendRank),
      order: 0,
      slide: {
        kind: "stat",
        id: "nights-attended",
        eyebrow: "Game nights",
        headline: `You came to ${me.nightsAttended} of ${me.nightsHeld} nights.`,
        body:
          rankLine(attendRank, "nights") ??
          variant(ctx, "nights-attended", [
            "Every one of them a table someone was glad you sat at.",
            "That's a lot of evenings well spent.",
          ]),
        value: percent(me.attendancePct),
        unit: "%",
        decimals: 0,
        rank: attendRank,
      },
    });
  }
  if (me.nightStreak >= 3) {
    const rank = flatteringRank(ctx, (m) => m.nightStreak);
    out.push({
      salience: 35 + me.nightStreak * 4 + rankBoost(rank),
      order: 1,
      slide: {
        kind: "stat",
        id: "nights-streak",
        eyebrow: "Unbroken",
        headline: `${me.nightStreak} game nights in a row without missing one.`,
        body: rankLine(rank, "nights in a row"),
        value: me.nightStreak,
        unit: "in a row",
        decimals: 0,
        rank,
        ...runOf(me.nightRun),
      },
    });
  }
  if (me.nightsAttended >= 4) {
    const wd = argmax(me.weekdayNights);
    out.push({
      salience: 30,
      order: 2,
      slide: {
        kind: "chart",
        id: "nights-weekday",
        eyebrow: "Your night",
        headline: `${WEEKDAYS[wd]}s are yours.`,
        body: `${plural(me.weekdayNights[wd], "night")} of yours fell on a ${WEEKDAYS[wd]}.`,
        chart: "columns",
        items: chart(me.weekdayNights, WEEKDAYS_SHORT, "night"),
        highlight: wd,
      },
    });
    const months = trimmedMonths(me.monthNights);
    if (months.values.length >= 2) {
      const best = argmax(me.monthNights);
      out.push({
        salience: 32,
        order: 3,
        slide: {
          kind: "chart",
          id: "nights-months",
          eyebrow: "Month by month",
          headline: `${MONTHS[best]} was your busiest month.`,
          body: `${plural(me.monthNights[best], "night")} at the table in ${MONTHS[best]} alone.`,
          chart: "columns",
          items: chart(months.values, months.labels, "night"),
          highlight: months.values.indexOf(me.monthNights[best]),
        },
      });
    }
  }
  if (me.places.length >= 2) {
    out.push({
      salience: 40 + me.places.length * 4,
      order: 4,
      slide: {
        kind: "ranking",
        id: "nights-places",
        eyebrow: "On the road",
        headline: `You played in ${plural(me.places.length, "different place")}.`,
        body:
          me.places[0].key === `host:${me.userId}`
            ? "Most of all at yours."
            : `Most of all at ${placeLabel(ctx, me.places[0])}.`,
        ...(me.places.length > 6 ? { more: me.places.length - 6 } : {}),
        items: me.places.slice(0, 6).map((p) => ({
          label: placeLabel(ctx, p),
          value: p.count,
          valueLabel: plural(p.count, "night"),
          place: p.key.startsWith("venue:")
            ? ("venue" as const)
            : p.key.startsWith("host:")
              ? ("home" as const)
              : ("street" as const),
        })),
      },
    });
  }
  if (me.hosts.length >= 2) {
    out.push({
      salience: 30 + me.hosts.length * 3,
      order: 5,
      slide: {
        kind: "ranking",
        id: "nights-hosts",
        eyebrow: "Thank your hosts",
        headline: `${plural(me.hosts.length, "different host")} opened their doors to you.`,
        items: me.hosts.slice(0, 5).map((h) => ({
          label: ctx.mentionPerson(h.key),
          value: h.count,
          valueLabel: plural(h.count, "night"),
          userId: h.key,
        })),
      },
    });
  }
  if (me.nightsHosted > 0) {
    const rank = flatteringRank(ctx, (m) => m.nightsHosted);
    out.push({
      salience: 55 + me.nightsHosted * 3 + rankBoost(rank),
      order: 6,
      slide: {
        kind: "stat",
        id: "nights-hosted",
        eyebrow: "The host",
        headline: `You hosted ${plural(me.nightsHosted, "night")}.`,
        body:
          me.peopleHosted > 0
            ? `${plural(me.peopleHosted, "person", "people")} sat at your table this year.`
            : undefined,
        value: me.nightsHosted,
        unit: me.nightsHosted === 1 ? "night hosted" : "nights hosted",
        decimals: 0,
        rank,
      },
    });
  }
  // Only a real pair: the overlap must be most of both people's nights.
  if (me.tableTwin && me.tableTwin.nights >= 3 && me.tableTwin.overlap >= 0.5) {
    const name = ctx.mentionPerson(me.tableTwin.userId);
    out.push({
      salience: 40 + Math.round(me.tableTwin.overlap * 30),
      order: 7,
      slide: {
        kind: "person",
        id: "nights-twin",
        eyebrow: "Your table twin",
        headline: `You and ${name} shared ${me.tableTwin.nights} nights.`,
        body:
          me.tableTwin.nights >= me.nightsAttended * 0.8
            ? "Wherever you went, they were there too."
            : "Some people come as a pair. Apparently, you two do.",
        userId: me.tableTwin.userId,
        valueLabel: plural(me.tableTwin.nights, "night"),
      },
    });
  }
  if (me.tablemates >= 5) {
    const rank = flatteringRank(ctx, (m) => m.tablemates);
    out.push({
      salience: 30 + rankBoost(rank),
      order: 8,
      slide: {
        kind: "stat",
        id: "nights-tablemates",
        eyebrow: "Your people",
        headline: `You shared a table with ${me.tablemates} different people.`,
        body: rankLine(rank, "people met"),
        value: me.tablemates,
        unit: "people",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.firstToRsvp >= 2) {
    const rank = flatteringRank(ctx, (m) => m.firstToRsvp);
    out.push({
      salience: 35 + me.firstToRsvp * 3 + rankBoost(rank),
      order: 9,
      slide: {
        kind: "stat",
        id: "nights-first-rsvp",
        eyebrow: "First in line",
        headline: `You were the first to say yes ${plural(me.firstToRsvp, "time")}.`,
        body: "Somebody has to get the night going.",
        value: me.firstToRsvp,
        unit: "first yeses",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.rsvpYes >= 5) {
    const kept = me.rsvpYesKept / me.rsvpYes;
    if (kept >= 0.85) {
      out.push({
        salience: 25 + percent(kept) / 5,
        order: 10,
        slide: {
          kind: "stat",
          id: "nights-reliable",
          eyebrow: "A word you keep",
          headline: `When you said yes, you came — ${me.rsvpYesKept} out of ${me.rsvpYes} times.`,
          value: percent(kept),
          unit: "%",
          decimals: 0,
        },
      });
    }
  }
  if (me.autoRsvps >= 3) {
    out.push({
      salience: 22,
      order: 11,
      slide: {
        kind: "stat",
        id: "nights-auto",
        eyebrow: "On autopilot",
        headline: `Your calendar said yes for you ${plural(me.autoRsvps, "time")}.`,
        body: "Mark yourself available and the night comes to you.",
        value: me.autoRsvps,
        unit: "auto-yeses",
        decimals: 0,
      },
    });
  }
  if (me.biggestTable && me.biggestTable.people >= 6) {
    out.push({
      salience: 28 + me.biggestTable.people,
      order: 12,
      slide: {
        kind: "stat",
        id: "nights-biggest",
        eyebrow: "Full house",
        headline: `${formatDay(me.biggestTable.dateKey)}: ${me.biggestTable.people} people, one night.`,
        body: "Your biggest night of the year.",
        value: me.biggestTable.people,
        unit: "people",
        decimals: 0,
      },
    });
  }
  if (me.privateInvites >= 1) {
    out.push({
      salience: 20 + me.privateInvites * 4,
      order: 13,
      slide: {
        kind: "stat",
        id: "nights-private",
        eyebrow: "On the guest list",
        headline: `You were invited to ${plural(me.privateInvites, "private night")}.`,
        value: me.privateInvites,
        unit: me.privateInvites === 1 ? "invitation" : "invitations",
        decimals: 0,
      },
    });
  }
  return chapterOf("nights", out);
}

// ── Availability ───────────────────────────────────────────────────────

export function availabilityFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  const marked = me.canDays + me.maybeDays;
  if (marked < 5) return [];
  const out: (Draft | null)[] = [];
  const rank = flatteringRank(ctx, (m) => m.canDays);
  const commitment = me.canDays / marked;
  const activeMonths = me.monthAvailable.filter((v) => v > 0).length;
  out.push({
    salience: 50 + rankBoost(rank),
    order: 0,
    slide: {
      kind: "stat",
      id: "availability-days",
      eyebrow: "Your calendar",
      headline: `You marked ${plural(marked, "day")} you could play.`,
      body:
        rankLine(rank, "days available") ??
        `That's about ${Math.max(1, Math.round(marked / Math.max(activeMonths, 1)))} a month.`,
      value: marked,
      unit: "days",
      decimals: 0,
      rank,
    },
  });
  out.push({
    salience: commitment >= 0.8 ? 40 : commitment <= 0.4 ? 38 : 20,
    order: 1,
    slide: {
      kind: "chart",
      id: "availability-commitment",
      eyebrow: "Yes or maybe?",
      headline:
        commitment >= 0.8
          ? "When you're in, you're in."
          : commitment <= 0.4
            ? "Professional keeper of options."
            : "A healthy mix of yes and maybe.",
      body: `${percent(commitment)} % of your days were a firm "can".`,
      chart: "donut",
      items: [
        { label: "Can", value: me.canDays, valueLabel: plural(me.canDays, "day") },
        { label: "Maybe", value: me.maybeDays, valueLabel: plural(me.maybeDays, "day") },
      ],
      highlight: 0,
    },
  });
  if (activeMonths >= 3) {
    const months = trimmedMonths(me.monthAvailable);
    const best = argmax(me.monthAvailable);
    out.push({
      salience: 26,
      order: 2,
      slide: {
        kind: "chart",
        id: "availability-months",
        eyebrow: "Free evenings",
        headline: `${MONTHS[best]} was your most open month.`,
        chart: "columns",
        items: chart(months.values, months.labels, "day"),
        highlight: months.values.indexOf(me.monthAvailable[best]),
      },
    });
  }
  if (me.leadDaysMedian !== null) {
    const lead = Math.round(me.leadDaysMedian);
    const rank = flatteringRank(ctx, (m) => m.leadDaysMedian);
    out.push({
      salience: 30 + (lead >= 14 ? 15 : lead <= 2 ? 15 : 0) + rankBoost(rank),
      order: 3,
      slide: {
        kind: "stat",
        id: "availability-lead",
        eyebrow: "Planning ahead",
        headline:
          lead >= 14
            ? `You plan ${plural(lead, "day")} ahead. The calendar loves you.`
            : lead <= 2
              ? "You decide on the day. Spontaneity is a skill."
              : `You usually marked a day ${plural(lead, "day")} before it.`,
        body: "Measured from when you marked each day.",
        value: lead,
        unit: "days ahead",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.plannedAround >= 3) {
    out.push({
      salience: 28,
      order: 4,
      slide: {
        kind: "stat",
        id: "availability-planned-around",
        eyebrow: "Counted on",
        headline: `${plural(me.plannedAround, "night")} were planned with you in the count.`,
        body: "Your availability is how nights get set.",
        value: me.plannedAround,
        unit: "nights",
        decimals: 0,
      },
    });
  }
  if (me.longestUnavailable && me.longestUnavailable.days >= 21) {
    out.push({
      salience: 18,
      order: 5,
      slide: {
        kind: "stat",
        id: "availability-break",
        eyebrow: "Time off",
        headline: `Your longest break: ${me.longestUnavailable.days} days, from ${formatDay(me.longestUnavailable.from)}.`,
        body: missedLine(ctx, me.longestUnavailable, [
          "The table didn't stop for you. Don't make it wait that long again.",
          "It was quieter than it should have been. Come back sooner next time.",
        ]),
        value: me.longestUnavailable.days,
        unit: "days",
        decimals: 0,
      },
    });
  }
  return chapterOf("availability", out);
}

// ── Votes ──────────────────────────────────────────────────────────────

/** A duration as the number and unit a big-number slide prints. */
export function durationParts(min: number): { value: number; unit: string } {
  if (min < 90)
    return {
      value: Math.max(0, Math.round(min)),
      unit: Math.round(min) === 1 ? "minute" : "minutes",
    };
  if (min < 48 * 60) return { value: Math.round(min / 60), unit: "hours" };
  return { value: Math.round(min / 1440), unit: "days" };
}

export function minutesLabel(min: number): string {
  if (min < 1) return "under a minute";
  if (min < 90) return plural(Math.round(min), "minute");
  if (min < 48 * 60) return plural(Math.round(min / 60), "hour");
  return plural(Math.round(min / 1440), "day");
}

export function voteFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  if (me.votes === 0 && me.purchasePolls === 0) return [];
  const out: (Draft | null)[] = [];
  if (me.votes > 0) {
    const rank = flatteringRank(ctx, (m) => m.votes);
    const split = [
      { label: "Hype", value: me.hype },
      { label: "Teach", value: me.teach },
      { label: "Learn", value: me.learn },
    ];
    const lead = [...split].sort((a, b) => b.value - a.value)[0];
    out.push({
      salience: 45 + rankBoost(rank),
      order: 0,
      slide: {
        kind: "chart",
        id: "votes-split",
        eyebrow: "Your votes",
        headline: `${plural(me.votes, "vote")} across ${plural(me.nightsVoted, "night")}.`,
        body:
          lead.label === "Teach" && me.teach >= 3
            ? `You offered to teach ${plural(me.teach, "game")}. Teachers make game nights.`
            : lead.label === "Learn" && me.learn >= 3
              ? `${plural(me.learn, "time")} you asked to learn something new.`
              : (rankLine(rank, "votes") ??
                (me.hype >= me.votes * 0.6 ? "Mostly pure hype." : undefined)),
        chart: "donut",
        items: split.map((s) => ({ ...s, valueLabel: plural(s.value, "vote") })),
        highlight: split.indexOf(lead),
      },
    });
  }
  if (me.voteDelayMedianMin !== null) {
    const rank = flatteringRank(ctx, (m) => m.voteDelayMedianMin, false);
    out.push({
      salience: 45 + rankBoost(rank) + (me.voteDelayMedianMin < 60 ? 10 : 0),
      order: 1,
      slide: {
        kind: "stat",
        id: "votes-speed",
        eyebrow: "Quick on the draw",
        headline: `Your vote usually landed ${minutesLabel(me.voteDelayMedianMin)} after a night opened.`,
        body:
          rank?.place === 1
            ? "The fastest voter in the group."
            : me.voteDelayFastestMin !== null
              ? `Your record: ${minutesLabel(me.voteDelayFastestMin)}.`
              : undefined,
        ...durationParts(me.voteDelayMedianMin),
        decimals: 0,
        rank,
      },
    });
  }
  if (me.distinctVoted >= 4) {
    const rank = flatteringRank(ctx, (m) => m.distinctVoted);
    out.push({
      salience: 30 + rankBoost(rank),
      order: 2,
      slide: {
        kind: "stat",
        id: "votes-variety",
        eyebrow: "Wide taste",
        headline: `You voted for ${plural(me.distinctVoted, "different game")}.`,
        body: rankLine(rank, "different games voted for"),
        value: me.distinctVoted,
        unit: "games",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.topVoted && me.topVoted.count >= 3) {
    out.push({
      salience: 40,
      order: 3,
      slide: {
        kind: "game",
        id: "votes-top",
        eyebrow: "Your campaign",
        headline: `You voted for ${ctx.mentionGame(me.topVoted.key)} ${plural(me.topVoted.count, "time")}.`,
        body: "Nobody can say you didn't make your case.",
        slug: me.topVoted.key,
        valueLabel: plural(me.topVoted.count, "vote"),
      },
    });
  }
  if (me.voteHitChances >= 3) {
    const rate = me.voteHits / me.voteHitChances;
    const rank = flatteringRank(ctx, (m) =>
      m.voteHitChances >= 3 ? m.voteHits / m.voteHitChances : null,
    );
    out.push({
      salience: 40 + (rate >= 0.6 ? 15 : 0) + rankBoost(rank),
      order: 4,
      slide: {
        kind: "stat",
        id: "votes-hit-rate",
        eyebrow: "Got what you wanted",
        headline: `On ${me.voteHits} of ${me.voteHitChances} nights, a game you voted for hit the table.`,
        body:
          rate >= 0.6
            ? "The group listens to you."
            : "The dice don't always agree with you — but they did plenty.",
        value: percent(rate),
        unit: "%",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.kingmaker >= 2) {
    out.push({
      salience: 50 + me.kingmaker * 3,
      order: 5,
      slide: {
        kind: "stat",
        id: "votes-kingmaker",
        eyebrow: "Kingmaker",
        headline: `${plural(me.kingmaker, "night")} your vote tipped the scales.`,
        body: "The winning game won by a single vote — yours — and then got played.",
        value: me.kingmaker,
        unit: "deciding votes",
        decimals: 0,
      },
    });
  }
  if (me.loneWolf >= 3) {
    out.push({
      salience: 22 + me.loneWolf,
      order: 6,
      slide: {
        kind: "stat",
        id: "votes-lone-wolf",
        eyebrow: "Lone wolf",
        headline: `${plural(me.loneWolf, "time")} you were the only one voting for a game.`,
        body: "Taste ahead of its time.",
        value: me.loneWolf,
        unit: "solo votes",
        decimals: 0,
      },
    });
  }
  if (me.gotAway) {
    out.push({
      salience: 35,
      order: 7,
      slide: {
        kind: "game",
        id: "votes-got-away",
        eyebrow: "The one that got away",
        headline: `You voted for ${ctx.mentionGame(me.gotAway.key)} on ${plural(me.gotAway.count, "night")} — and never played it.`,
        body: "Next year. Surely.",
        slug: me.gotAway.key,
        valueLabel: plural(me.gotAway.count, "night"),
      },
    });
  }
  if (me.purchasePolls > 0) {
    out.push({
      salience: 20 + me.purchaseWins * 10,
      order: 8,
      slide: {
        kind: "stat",
        id: "votes-purchase",
        eyebrow: "The shopping list",
        headline:
          me.purchaseWins > 0
            ? `You picked the winner in ${me.purchaseWins} of ${plural(me.purchasePolls, "purchase vote")}.`
            : `You had your say in ${plural(me.purchasePolls, "purchase vote")}.`,
        value: me.purchasePolls,
        unit: "polls",
        decimals: 0,
      },
    });
  }
  return chapterOf("votes", out);
}

// ── Played ─────────────────────────────────────────────────────────────

export function playedFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  if (me.matches === 0) return [];
  const out: (Draft | null)[] = [];
  // The opening box already showed how many games: this slide asks for
  // (and then tells) what the member can't know off-hand — how many
  // DIFFERENT games those were. How many were new to them rides along here
  // rather than on a card of its own right after (in a first year of data,
  // "new" is nearly every title, the same number again), and only when
  // earlier years make "new" mean something.
  const rank = flatteringRank(ctx, (m) => m.distinctGames);
  const fresh = me.newToMe.length;
  const newLine =
    ctx.metrics.group.historyBefore && fresh >= 2 && fresh < me.distinctGames
      ? `${fresh} of them were new to you.`
      : null;
  out.push({
    salience: 70 + rankBoost(rank),
    order: 0,
    slide: {
      kind: "stat",
      id: "played-matches",
      eyebrow: "Different games",
      headline:
        me.distinctGames === 1
          ? me.matches === 1
            ? "One game, and it was a good one."
            : `All ${plural(me.matches, "game")} were the same title.`
          : `Your ${plural(me.matches, "game")} were ${plural(me.distinctGames, "different title")}.`,
      body: newLine ?? rankLine(rank, "different games"),
      value: me.distinctGames,
      unit: me.distinctGames === 1 ? "different game" : "different games",
      decimals: 0,
      rank,
    },
  });
  if (me.topGames.length >= 2) {
    out.push({
      salience: 75,
      order: 1,
      slide: {
        kind: "ranking",
        id: "played-top",
        eyebrow: "Your top games",
        headline: `${ctx.mentionGame(me.topGames[0].key)} was your game of the year.`,
        items: me.topGames.map((g) => ({
          label: ctx.mentionGame(g.key),
          value: g.count,
          valueLabel: plural(g.count, "play"),
          slug: g.key,
        })),
      },
    });
  } else if (me.topGames.length === 1) {
    out.push({
      salience: 60,
      order: 1,
      slide: {
        kind: "game",
        id: "played-top",
        eyebrow: "Your game of the year",
        headline: ctx.mentionGame(me.topGames[0].key),
        slug: me.topGames[0].key,
        valueLabel: plural(me.topGames[0].count, "play"),
      },
    });
  }
  if (me.genres.length >= 2) {
    out.push({
      salience: 30,
      order: 3,
      slide: {
        kind: "chart",
        id: "played-genres",
        eyebrow: "Your flavour",
        headline: `Mostly ${me.genres[0].key.toLowerCase()} games.`,
        chart: "donut",
        items: me.genres.slice(0, 5).map((g) => ({
          label: g.key,
          value: g.count,
          valueLabel: plural(g.count, "game"),
        })),
        highlight: 0,
      },
    });
  }
  if (me.heaviest && me.heaviest.weight >= 3) {
    out.push({
      salience: 25 + me.heaviest.weight * 5,
      order: 4,
      slide: {
        kind: "game",
        id: "played-heaviest",
        eyebrow: "Heavy lifting",
        headline: `Your heaviest game: ${ctx.mentionGame(me.heaviest.slug)}.`,
        body: `${me.heaviest.weight.toFixed(1)} out of 5 on the weight scale. Brain fully engaged.`,
        slug: me.heaviest.slug,
        valueLabel: `${me.heaviest.weight.toFixed(1)} / 5`,
      },
    });
  }
  if (me.coopPlays >= 2 && me.competitivePlays >= 2) {
    out.push({
      salience: 22,
      order: 5,
      slide: {
        kind: "chart",
        id: "played-coop",
        eyebrow: "Friend or foe",
        headline:
          me.coopPlays > me.competitivePlays
            ? "You'd rather win together."
            : "Mostly you came to compete.",
        chart: "donut",
        items: [
          {
            label: "Against each other",
            value: me.competitivePlays,
            valueLabel: plural(me.competitivePlays, "game"),
          },
          { label: "Together", value: me.coopPlays, valueLabel: plural(me.coopPlays, "game") },
        ],
        highlight: me.coopPlays > me.competitivePlays ? 1 : 0,
      },
    });
  }
  const longest = [...me.campaigns].sort((a, b) => b.sessions - a.sessions)[0];
  if (longest && longest.sessions >= 2) {
    out.push({
      salience: 35 + longest.sessions * 3,
      order: 6,
      slide: {
        kind: "game",
        id: "played-campaign",
        eyebrow: "The long game",
        headline: `${plural(longest.sessions, "sitting")} of ${ctx.mentionGame(longest.slug)}.`,
        body:
          longest.won === true
            ? "And you saw it through to victory."
            : longest.won === false
              ? "It didn't end the way you hoped. It was an adventure."
              : "A story still being told.",
        slug: longest.slug,
        valueLabel: plural(longest.sessions, "session"),
      },
    });
  }
  // The hours open the story (the box's third card) whenever there were nights;
  // only a member without nights hears them here.
  if (me.minutesAtTable >= 600 && me.nightsAttended === 0) {
    const r = flatteringRank(ctx, (m) => m.minutesAtTable);
    out.push({
      salience: 40 + rankBoost(r),
      order: 7,
      slide: {
        kind: "stat",
        id: "played-hours",
        eyebrow: "Time at the table",
        headline: `Roughly ${hoursLabel(me.minutesAtTable)} of playing.`,
        body: rankLine(r, "hours played") ?? "Going by each game's box time.",
        value: Math.round(me.minutesAtTable / 60),
        unit: "hours",
        decimals: 0,
        rank: r,
      },
    });
  }
  if (me.awayPlays >= 2) {
    out.push({
      salience: 18,
      order: 8,
      slide: {
        kind: "stat",
        id: "played-away",
        eyebrow: "Off the calendar",
        headline: `${plural(me.awayPlays, "game")} happened away from game night.`,
        body: "The table travels with you.",
        value: me.awayPlays,
        unit: "games",
        decimals: 0,
      },
    });
  }
  if (me.tableSizeMedian !== null && me.matches >= 5) {
    const size = Math.round(me.tableSizeMedian);
    out.push({
      salience: 12,
      order: 9,
      slide: {
        kind: "stat",
        id: "played-table-size",
        eyebrow: "Your table",
        headline: size <= 2 ? "Head to head was your thing." : `Your usual table: ${size} players.`,
        value: size,
        unit: "players",
        decimals: 0,
      },
    });
  }
  return chapterOf("played", out);
}

// ── Performance ────────────────────────────────────────────────────────

function traitLabel(id: string): string {
  return SKILL_TRAITS.find((t) => t.id === id)?.label ?? id;
}

export function performanceFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  const decisive = me.wins + me.losses + me.draws;
  const out: (Draft | null)[] = [];
  if (me.wins > 0) {
    const rank = flatteringRank(ctx, (m) => m.wins);
    const rateRank = flatteringRank(ctx, (m) =>
      m.wins + m.losses + m.draws >= 8 ? m.winRate : null,
    );
    out.push({
      salience: 60 + rankBoost(rank ?? rateRank),
      order: 0,
      slide: {
        kind: "stat",
        id: "performance-wins",
        eyebrow: "Victories",
        headline: `You won ${plural(me.wins, "game")}.`,
        body: rank
          ? rankLine(rank, "wins")
          : decisive >= 5
            ? `That's ${percent(me.winRate ?? 0)} % of the games that had a winner.`
            : undefined,
        value: me.wins,
        unit: me.wins === 1 ? "win" : "wins",
        decimals: 0,
        rank: rank ?? rateRank,
      },
    });
  }
  if (me.bestGame) {
    out.push({
      salience: 45 + (me.bestGame.wins / me.bestGame.plays) * 20,
      order: 1,
      slide: {
        kind: "game",
        id: "performance-best-game",
        eyebrow: "Your best game",
        headline: `${ctx.mentionGame(me.bestGame.slug)}: ${me.bestGame.wins} wins from ${me.bestGame.plays} plays.`,
        body: variant(ctx, "best-game", [
          "Sit down at this one and the others know.",
          "If you're looking for a rematch, choose a different game.",
        ]),
        slug: me.bestGame.slug,
        valueLabel: `${percent(me.bestGame.wins / me.bestGame.plays)} % won`,
      },
    });
  }
  if (me.winStreak >= 3) {
    const rank = flatteringRank(ctx, (m) => m.winStreak);
    out.push({
      salience: 40 + me.winStreak * 5 + rankBoost(rank),
      order: 2,
      slide: {
        kind: "stat",
        id: "performance-streak",
        eyebrow: "On fire",
        headline: `${me.winStreak} wins in a row.`,
        body: rankLine(rank, "wins in a row"),
        value: me.winStreak,
        unit: "straight wins",
        decimals: 0,
        rank,
        ...runOf(me.winRun),
      },
    });
  }
  if (me.upset) {
    out.push({
      salience: 50 + Math.round((1 - me.upset.chance) * 25),
      order: 3,
      slide: {
        kind: "game",
        id: "performance-upset",
        eyebrow: "Against the odds",
        headline: `On ${formatDay(me.upset.dateKey)} you won ${ctx.mentionGame(me.upset.slug)} with a ${Math.max(1, percent(me.upset.chance))} % chance.`,
        body: me.upset.team
          ? "By everyone's ratings your team was the outsider. Nobody told you."
          : me.upset.table <= 2
            ? "By the ratings you were the outsider. Nobody told you."
            : `By everyone's ratings, ${me.upset.table - 1} opponents had you as the outsider. Nobody told you.`,
        slug: me.upset.slug,
        valueLabel: `${Math.max(1, percent(me.upset.chance))} % odds`,
      },
    });
  }
  // The giant gets its own slide only when no versus slide already names them.
  const giantId = me.giantSlayer?.userId;
  const nemesisShown = me.nemesis !== null && me.nemesis.beatMe >= 3;
  const giantInVersus =
    giantId !== undefined &&
    ((nemesisShown && me.nemesis?.userId === giantId) ||
      (me.rival?.userId === giantId && me.rival.iBeat >= 3));
  if (me.giantSlayer && me.giantSlayer.ahead >= 2 && !giantInVersus) {
    out.push({
      salience: 40 + me.giantSlayer.ahead * 5,
      order: 4,
      slide: {
        kind: "person",
        id: "performance-giant",
        eyebrow: "Giant slayer",
        headline: `You finished ahead of ${ctx.mentionPerson(me.giantSlayer.userId)} — the group's highest-rated player — ${plural(me.giantSlayer.ahead, "time")}.`,
        userId: me.giantSlayer.userId,
        valueLabel: `${plural(me.giantSlayer.ahead, "time")} ahead`,
      },
    });
  }
  const giantNote = " And they're the group's highest-rated player.";
  if (me.nemesis && me.nemesis.beatMe >= 3) {
    out.push({
      salience: 45,
      order: 5,
      slide: {
        kind: "versus",
        id: "performance-nemesis",
        eyebrow: "Your nemesis",
        headline: `${ctx.mentionPerson(me.nemesis.userId)} finished ahead of you ${plural(me.nemesis.beatMe, "time")}.`,
        body:
          (me.nemesis.iBeat > 0
            ? `You got them back ${plural(me.nemesis.iBeat, "time")}. The rivalry continues.`
            : "Next year is a new year.") + (me.nemesis.userId === giantId ? giantNote : ""),
        userId: me.nemesis.userId,
        mine: me.nemesis.iBeat,
        theirs: me.nemesis.beatMe,
        mineLabel: "you ahead",
        theirsLabel: "them ahead",
      },
    });
  }
  if (me.rival && me.rival.iBeat >= 3 && me.rival.userId !== me.nemesis?.userId) {
    out.push({
      salience: 42,
      order: 6,
      slide: {
        kind: "versus",
        id: "performance-rival",
        eyebrow: "Favourite opponent",
        headline: `You finished ahead of ${ctx.mentionPerson(me.rival.userId)} ${plural(me.rival.iBeat, "time")}.`,
        body:
          me.rival.userId === giantId
            ? "The group's highest-rated player, no less. They'll want a word about that."
            : "They'll want a word about that.",
        userId: me.rival.userId,
        mine: me.rival.iBeat,
        theirs: me.rival.beatMe,
        mineLabel: "you ahead",
        theirsLabel: "them ahead",
      },
    });
  }
  if (me.closestWin) {
    out.push({
      salience: 30 + (me.closestWin.margin <= 1 ? 15 : 0),
      order: 7,
      slide: {
        kind: "game",
        id: "performance-closest",
        eyebrow: "Photo finish",
        headline: `You won ${ctx.mentionGame(me.closestWin.slug)} by ${plural(me.closestWin.margin, "point")}.`,
        body: "Your closest win of the year.",
        slug: me.closestWin.slug,
        valueLabel: `+${formatNumber(me.closestWin.margin)}`,
      },
    });
  }
  if (me.biggestWin && me.biggestWin.share >= 0.3 && me.biggestWin.slug !== me.closestWin?.slug) {
    out.push({
      salience: 30,
      order: 8,
      slide: {
        kind: "game",
        id: "performance-blowout",
        eyebrow: "No contest",
        headline: `Your biggest win: ${ctx.mentionGame(me.biggestWin.slug)}, by ${plural(me.biggestWin.margin, "point")}.`,
        slug: me.biggestWin.slug,
        valueLabel: `+${formatNumber(me.biggestWin.margin)}`,
      },
    });
  }
  if (me.personalBest) {
    out.push({
      salience: 22,
      order: 9,
      slide: {
        kind: "game",
        id: "performance-high-score",
        eyebrow: "Personal best",
        headline: `${formatNumber(me.personalBest.score)} points in ${ctx.mentionGame(me.personalBest.slug)}.`,
        body: `Your best score across ${plural(me.personalBest.plays, "game")} of it.`,
        slug: me.personalBest.slug,
        valueLabel: `${formatNumber(me.personalBest.score)} pts`,
      },
    });
  }
  if (me.coopDecided >= 3) {
    const rate = me.coopWins / me.coopDecided;
    out.push({
      salience: 25 + (rate >= 0.6 ? 10 : 0),
      order: 10,
      slide: {
        kind: "stat",
        id: "performance-coop",
        eyebrow: "Together",
        headline: `Your team beat the game ${me.coopWins} of ${me.coopDecided} times.`,
        value: percent(rate),
        unit: "%",
        decimals: 0,
      },
    });
  }
  if (me.bigTableWin && me.bigTableWin.beaten >= 4) {
    const { table, beaten, team, slug } = me.bigTableWin;
    const game = ctx.mentionGame(slug);
    out.push({
      salience: 28 + beaten * 2,
      order: 11,
      slide: {
        kind: "game",
        id: "performance-big-table",
        eyebrow: "Crowded table",
        headline:
          team > 1
            ? `Your team won ${aOrAn(table)} ${table}-player game of ${game}.`
            : `You won ${aOrAn(table)} ${table}-player game of ${game}.`,
        body:
          team > 1
            ? `You and ${plural(team - 1, "teammate")} beat ${beaten} people.`
            : `Beating ${beaten} people at once takes something.`,
        slug,
        valueLabel: team > 1 ? `${team} v ${beaten}` : `1st of ${table}`,
      },
    });
  }
  if (me.traitGrowth && me.traitGrowth.to - me.traitGrowth.from >= 5) {
    out.push({
      salience: 40 + (me.traitGrowth.to - me.traitGrowth.from),
      order: 12,
      slide: {
        kind: "stat",
        id: "performance-growth",
        eyebrow: "Levelled up",
        headline: `Your ${traitLabel(me.traitGrowth.trait)} rose from ${me.traitGrowth.from} to ${me.traitGrowth.to}.`,
        body: "Your biggest step forward on the skill chart.",
        value: me.traitGrowth.to,
        unit: `/ 100 ${traitLabel(me.traitGrowth.trait)}`,
        decimals: 0,
      },
    });
  } else if (me.topTrait && me.topTrait.score >= 60) {
    out.push({
      salience: 30,
      order: 12,
      slide: {
        kind: "stat",
        id: "performance-top-trait",
        eyebrow: "Your strength",
        headline: `${traitLabel(me.topTrait.trait)} is your superpower.`,
        body: "Your highest score on the skill chart.",
        value: me.topTrait.score,
        unit: "/ 100",
        decimals: 0,
      },
    });
  }
  return chapterOf("performance", out);
}

// ── Online & trainers ──────────────────────────────────────────────────

const DECK_LABELS: Record<string, string> = {
  quiz: "quiz trainer",
  quiztopia: "Quiztopia trainer",
  geography: "geography trainer",
  "chess-w": "chess drills",
  "chess-b": "chess drills",
};

export function onlineFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  const out: (Draft | null)[] = [];
  if (me.onlineGames > 0) {
    const rank = flatteringRank(ctx, (m) => m.onlineGames);
    out.push({
      salience: 35 + Math.min(me.onlineGames, 30) + rankBoost(rank),
      order: 0,
      slide: {
        kind: "stat",
        id: "online-games",
        eyebrow: "Online",
        headline: `${plural(me.onlineGames, "game")} on the site, ${plural(me.onlineWins, "win")}.`,
        body:
          me.onlineTop && me.onlineTop.count >= 3
            ? `Mostly ${ctx.mentionGame(me.onlineTop.key)} — ${plural(me.onlineTop.count, "game")}.`
            : undefined,
        value: me.onlineGames,
        unit: "online games",
        decimals: 0,
        rank,
        slug: me.onlineTop?.key,
      },
    });
  }
  if (me.hardestAiBeaten && me.hardestAiBeaten.tier >= 2) {
    out.push({
      salience: 30 + me.hardestAiBeaten.tier * 6,
      order: 1,
      slide: {
        kind: "game",
        id: "online-ai",
        eyebrow: "Machine breaker",
        headline: `You beat ${me.hardestAiBeaten.label} at ${ctx.mentionGame(me.hardestAiBeaten.slug)}.`,
        body: `${me.hardestAiBeaten.tierName} difficulty. The robots have noted your name.`,
        slug: me.hardestAiBeaten.slug,
        valueLabel: me.hardestAiBeaten.tierName,
      },
    });
  }
  if (me.humanRooms >= 2) {
    out.push({
      salience: 25,
      order: 2,
      slide: {
        kind: "stat",
        id: "online-rooms",
        eyebrow: "Remote table",
        headline: `${plural(me.humanRooms, "online game")} with other people from the group.`,
        value: me.humanRooms,
        unit: "rooms",
        decimals: 0,
      },
    });
  }
  if (me.storyteller >= 1) {
    out.push({
      salience: 35 + me.storyteller * 4,
      order: 3,
      slide: {
        kind: "stat",
        id: "online-storyteller",
        eyebrow: "The Storyteller",
        headline: `You ran Blood on the Clocktower ${plural(me.storyteller, "time")}.`,
        body: "Somebody has to know where the Demon is.",
        value: me.storyteller,
        unit: "games run",
        decimals: 0,
        slug: "blood-on-the-clocktower",
      },
    });
  }
  if (me.duetCities >= 1) {
    out.push({
      salience: 30 + me.duetCities * 3,
      order: 4,
      slide: {
        kind: "stat",
        id: "online-duet",
        eyebrow: "Agents abroad",
        headline: `You cleared ${plural(me.duetCities, "city", "cities")} on the Duet mission map.`,
        value: me.duetCities,
        unit: me.duetCities === 1 ? "city" : "cities",
        decimals: 0,
        slug: "codenames-duet",
      },
    });
  }
  if (me.trainerReviews >= 50) {
    const rank = flatteringRank(ctx, (m) => m.trainerReviews);
    const deck = me.trainerDecks[0]?.key;
    out.push({
      salience: 35 + Math.min(25, me.trainerReviews / 40) + rankBoost(rank),
      order: 5,
      slide: {
        kind: "stat",
        id: "online-trainer",
        eyebrow: "Study hall",
        headline: `${formatNumber(me.trainerReviews)} answers in the ${DECK_LABELS[deck ?? ""] ?? "trainers"}.`,
        body:
          me.trainerIntroduced > 0
            ? `${plural(me.trainerIntroduced, "new card")} learned over ${plural(me.trainerDays, "day")}${me.trainerAccuracy !== null ? `, ${percent(me.trainerAccuracy)} % remembered` : ""}.`
            : undefined,
        value: me.trainerReviews,
        unit: "answers",
        decimals: 0,
        rank,
      },
    });
  }
  if (me.trainerStreak >= 5) {
    out.push({
      salience: 25 + me.trainerStreak,
      order: 6,
      slide: {
        kind: "stat",
        id: "online-trainer-streak",
        eyebrow: "Daily habit",
        headline: `${me.trainerStreak} days of study in a row.`,
        value: me.trainerStreak,
        unit: "day streak",
        decimals: 0,
        ...stretchOf(me.trainerStreakFrom, me.trainerStreak),
      },
    });
  }
  if (me.chessImported >= 20) {
    out.push({
      salience: 20,
      order: 7,
      slide: {
        kind: "stat",
        id: "online-chess",
        eyebrow: "Opening prep",
        headline: `${formatNumber(me.chessImported)} of your chess games feed your opening trainer.`,
        value: me.chessImported,
        unit: "games",
        decimals: 0,
        slug: "chess",
      },
    });
  }
  return chapterOf("online", out);
}

// ── Site ───────────────────────────────────────────────────────────────

const PAGE_NAMES: Record<string, string> = {
  home: "the home page",
  calendar: "the calendar",
  history: "match history",
  players: "the players page",
  games: "the game library",
  profile: "profiles",
  "profile-matches": "match records",
  "profile-collection": "collections",
  "profile-nights": "night records",
  "profile-skill": "skill charts",
  play: "the game rooms",
  "play-solo": "solo games",
  "play-room": "online rooms",
  trainer: "the trainers",
  "trainer-study": "the trainers",
  night: "night cards",
  admin: "the admin desk",
};

function hourLabel(h: number): string {
  return `${String(h).padStart(2, "0")}:00`;
}

export function siteFacts(ctx: FactContext): Candidate[] {
  const { me, metrics } = ctx;
  if (me.activeDays < 3) return [];
  const since = metrics.group.presenceSince;
  const sinceLabel = since && since > ctx.inputs.period.start ? ` since ${formatDay(since)}` : "";
  const out: (Draft | null)[] = [];
  const rank = flatteringRank(ctx, (m) => m.activeDays);
  out.push({
    salience: 45 + rankBoost(rank),
    order: 0,
    slide: {
      kind: "stat",
      id: "site-days",
      eyebrow: "On the site",
      headline: `You were on the site on ${plural(me.activeDays, "day")}${sinceLabel}.`,
      body: rankLine(rank, "days on the site"),
      value: me.activeDays,
      unit: "days",
      decimals: 0,
      rank,
    },
  });
  if (me.siteStreak >= 5) {
    out.push({
      salience: 25 + me.siteStreak,
      order: 1,
      slide: {
        kind: "stat",
        id: "site-streak",
        eyebrow: "On the site",
        headline: `You opened the site ${me.siteStreak} days in a row.`,
        body:
          me.siteStreakFrom &&
          addDays(me.siteStreakFrom, me.siteStreak - 1) >= ctx.inputs.period.asOf
            ? "Your longest run of visits this year, and it's still going."
            : "Your longest run of visits this year.",
        value: me.siteStreak,
        unit: "day streak",
        decimals: 0,
        ...stretchOf(me.siteStreakFrom, me.siteStreak),
      },
    });
  }
  if (me.longestAbsence && me.longestAbsence.days >= 10) {
    out.push({
      salience: 30 + Math.min(20, me.longestAbsence.days / 3),
      order: 2,
      slide: {
        kind: "stat",
        id: "site-absence",
        eyebrow: "Gone quiet",
        headline: `Your longest disappearance: ${me.longestAbsence.days} days, from ${formatDay(me.longestAbsence.from)}.`,
        body: missedLine(ctx, me.longestAbsence, [
          "We noticed. Every single day of it.",
          "We kept checking. You never showed.",
        ]),
        value: me.longestAbsence.days,
        unit: "days away",
        decimals: 0,
      },
    });
  }
  const total = me.hours.reduce((s, v) => s + v, 0);
  if (total >= 30) {
    const peak = argmax(me.hours);
    const night = me.hours
      .slice(22)
      .concat(me.hours.slice(0, 4))
      .reduce((s, v) => s + v, 0);
    const morning = me.hours.slice(5, 10).reduce((s, v) => s + v, 0);
    const owl = night / total >= 0.25;
    const lark = morning / total >= 0.3;
    const buckets = [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({
      label: hourLabel(h),
      value: me.hours.slice(h, h + 3).reduce((s, v) => s + v, 0),
    }));
    out.push({
      salience: owl || lark ? 38 : 20,
      order: 3,
      slide: {
        kind: "chart",
        id: "site-hours",
        eyebrow: owl ? "Night owl" : lark ? "Early bird" : "Your hour",
        headline: owl
          ? "You do your best clicking after dark."
          : lark
            ? "Up early and straight to the calendar."
            : `You were most often around at ${hourLabel(peak)}.`,
        chart: "columns",
        items: buckets.map((b) => ({ ...b, valueLabel: plural(b.value, "visit") })),
        highlight: Math.floor(peak / 3),
      },
    });
  }
  if (me.topPage && me.pageViews >= 30) {
    out.push({
      salience: 18,
      order: 4,
      slide: {
        kind: "stat",
        id: "site-top-page",
        eyebrow: "Favourite corner",
        headline: `Most of your clicks went to ${PAGE_NAMES[me.topPage.key] ?? "the site"}.`,
        body: `${plural(me.pageViews, "page")} opened in all.`,
        value: me.topPage.count,
        unit: "visits",
        decimals: 0,
      },
    });
  }
  if (me.themeChanges + me.avatarSaves >= 3) {
    out.push({
      salience: 15 + me.themeChanges + me.avatarSaves,
      order: 5,
      slide: {
        kind: "stat",
        id: "site-style",
        eyebrow: "Style points",
        headline: `${plural(me.themeChanges, "theme change")} and ${plural(me.avatarSaves, "new avatar")}.`,
        body: "Looking good matters.",
        value: me.themeChanges + me.avatarSaves,
        unit: "makeovers",
        decimals: 0,
      },
    });
  }
  return chapterOf("site", out);
}

// ── Shelf ──────────────────────────────────────────────────────────────

export function shelfFacts(ctx: FactContext): Candidate[] {
  const { me } = ctx;
  if (me.owned === 0) return [];
  const out: (Draft | null)[] = [];
  if (me.shelfPlays >= 3) {
    const rank = flatteringRank(ctx, (m) => m.shelfPlays);
    out.push({
      salience: 45 + rankBoost(rank),
      order: 0,
      slide: {
        kind: "stat",
        id: "shelf-plays",
        eyebrow: "Your shelf",
        headline: `You played games from your own shelf ${plural(me.shelfPlays, "time")}.`,
        body:
          me.shelfTop && me.shelfTop.count >= 2
            ? `${ctx.mentionGame(me.shelfTop.key)} came off your shelf most — ${plural(me.shelfTop.count, "play")}.`
            : "Good to see them out of the box.",
        value: me.shelfPlays,
        unit: "plays",
        decimals: 0,
        rank,
        slug: me.shelfTop?.key,
      },
    });
  }
  if (me.acquired.length >= 1) {
    out.push({
      salience: 30 + me.acquired.length * 3,
      order: 1,
      slide: {
        kind: "ranking",
        id: "shelf-new",
        eyebrow: "New on the shelf",
        headline: `You added ${plural(me.acquired.length, "game")} this year.`,
        body: "Only you can see this one.",
        items: me.acquired.slice(-5).map((a) => ({
          label: ctx.mentionGame(a.slug),
          value: 1,
          valueLabel: formatDay(a.on),
          slug: a.slug,
        })),
      },
    });
  }
  if (me.dustCollectors.length >= 1) {
    const slug = me.dustCollectors[0];
    out.push({
      salience: 22,
      order: 2,
      slide: {
        kind: "game",
        id: "shelf-dust",
        eyebrow: "Gathering dust",
        headline: `${ctx.mentionGame(slug)} never made it to the table this year.`,
        body:
          me.dustCollectors.length > 1
            ? `Nor did ${plural(me.dustCollectors.length - 1, "other game")} of yours. Bring one along?`
            : "Bring it along next time?",
        slug,
        // The sticker is on this one box, so it speaks for this box alone.
        valueLabel: "0 plays",
      },
    });
  }
  return chapterOf("shelf", out);
}

/** A run of `length` days from `from`, for the year strip. */
function stretchOf(
  from: string | null,
  length: number,
): { stretch?: Extract<WrappedSlide, { kind: "stat" }>["stretch"] } {
  if (!from || length < 1) return {};
  const to = addDays(from, length - 1);
  return { stretch: { from, to, span: `${formatDay(from)} – ${formatDay(to)}` } };
}

/** A streak slide's `run`: the run in its season, with its days when known. */
function runOf(run: RunWindow | null): { run?: WrappedRun } {
  if (!run) return {};
  const span =
    run.first && run.last
      ? run.first === run.last
        ? formatDay(run.first)
        : `${formatDay(run.first)} – ${formatDay(run.last)}`
      : undefined;
  return {
    run: { marks: run.marks, from: run.from, length: run.length, ...(span ? { span } : {}) },
  };
}
