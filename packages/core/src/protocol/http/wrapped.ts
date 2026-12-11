// Board Games Wrapped — a member's year in review, as a story of slides.
//
// The story is computed ONCE per edition (`core/wrapped/compute.ts`, run by the
// server's admin "build draft"), frozen into `wrapped_stories`, and served as
// is: the web player renders slides and never recomputes a number. Every slide
// is self-describing (its own copy and values), so an old edition keeps
// rendering after the compute changes.

import { z } from "zod";
import { DateKeySchema } from "../common.ts";

export const WRAPPED_CHAPTERS = [
  "intro",
  "nights",
  "availability",
  "votes",
  "played",
  "performance",
  "online",
  "site",
  "shelf",
  "you",
  "group",
  "outro",
] as const;
export const WrappedChapterSchema = z.enum(WRAPPED_CHAPTERS);
export type WrappedChapter = z.infer<typeof WrappedChapterSchema>;

/** A rank among the group — only ever shown when it flatters. */
export const WrappedRankSchema = z.object({
  place: z.number().int().min(1),
  of: z.number().int().min(1),
  /** Who placed above, for 2nd and 3rd ("Simon", "Simon and Ann") — frozen copy. */
  behind: z.string().max(80).optional(),
});
export type WrappedRank = z.infer<typeof WrappedRankSchema>;

const Base = {
  /** Stable fact id (`nights-attended`, `votes-speed`, …), unique per story. */
  id: z.string().min(1).max(64),
  chapter: WrappedChapterSchema,
  /** Small caps line above the headline. */
  eyebrow: z.string().max(80),
  headline: z.string().max(200),
  body: z.string().max(400).optional(),
};

const ItemSchema = z.object({
  label: z.string().max(120),
  value: z.number(),
  /** Pre-formatted value ("12 plays", "63 %"). */
  valueLabel: z.string().max(40),
  slug: z.string().max(80).optional(),
  userId: z.string().max(100).optional(),
  /** A place row's kind: a named club house, someone's home, or a street. */
  place: z.enum(["venue", "home", "street"]).optional(),
});
export type WrappedItem = z.infer<typeof ItemSchema>;

/** The member's year printed like the back of a game box. */
export const WrappedBoxSchema = z.object({
  /** Smallest and biggest table played at. */
  players: z.tuple([z.number().int().min(1), z.number().int().min(1)]).nullable(),
  /** Hours at the table (BGG playing time × plays). */
  hours: z.number().int().min(0),
  /** BGG weight averaged over plays, 1–5. */
  weight: z.number().min(0).max(5).nullable(),
  /** The day the member joined (YYYY-MM-DD). */
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type WrappedBox = z.infer<typeof WrappedBoxSchema>;

/** A streak shown in its season: the marks around the run, and where the run starts. */
export const WrappedRunSchema = z.object({
  marks: z
    .array(z.enum(["on", "off", "tie"]))
    .min(1)
    .max(40),
  from: z.number().int().min(0),
  length: z.number().int().min(1),
  /** "12 Jul – 26 Jul", when the days are known. */
  span: z.string().max(40).optional(),
});
export type WrappedRun = z.infer<typeof WrappedRunSchema>;

export const WrappedSlideSchema = z.discriminatedUnion("kind", [
  /** A chapter opener. */
  z.object({ kind: z.literal("chapter"), ...Base }),
  /** One big number. */
  z.object({
    kind: z.literal("stat"),
    ...Base,
    value: z.number(),
    /** Digits after the point when counting up. */
    decimals: z.number().int().min(0).max(2).default(0),
    /** "%", "nights", "h" … printed beside the number. */
    unit: z.string().max(24).optional(),
    rank: WrappedRankSchema.optional(),
    /** A game the number is about (its art is the slide's backdrop). */
    slug: z.string().max(80).optional(),
    /** A streak's run in its season (optional: other numbers and older stories have none). */
    run: WrappedRunSchema.optional(),
    /** A run of days with no season around it (days on the site, days of
     * study), drawn as one stretch on a strip of the year. */
    stretch: z
      .object({
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        span: z.string().max(40),
      })
      .optional(),
  }),
  /** A short ranked list (top games, places, hosts). */
  z.object({
    kind: z.literal("ranking"),
    ...Base,
    items: z.array(ItemSchema).min(1).max(6),
    /** How many more there were than `items` lists (places past the sixth). */
    more: z.number().int().min(1).optional(),
  }),
  /** A column or donut chart over labelled values. */
  z.object({
    kind: z.literal("chart"),
    ...Base,
    chart: z.enum(["columns", "donut"]),
    items: z.array(ItemSchema).min(2).max(24),
    /** Index of the bar to light up. */
    highlight: z.number().int().min(0).optional(),
  }),
  /** One other member (table twin, nemesis, …). */
  z.object({
    kind: z.literal("person"),
    ...Base,
    userId: z.string().min(1).max(100),
    valueLabel: z.string().max(40),
  }),
  /** You v them, two numbers. */
  z.object({
    kind: z.literal("versus"),
    ...Base,
    userId: z.string().min(1).max(100),
    mine: z.number(),
    theirs: z.number(),
    mineLabel: z.string().max(40),
    theirsLabel: z.string().max(40),
  }),
  /** One game, with its art. */
  z.object({
    kind: z.literal("game"),
    ...Base,
    slug: z.string().min(1).max(80),
    valueLabel: z.string().max(60).optional(),
  }),
  /** The member's player personality. */
  z.object({
    kind: z.literal("archetype"),
    ...Base,
    archetypeId: z.string().min(1).max(40),
    name: z.string().max(60),
    reasons: z.array(z.string().max(120)).max(4),
  }),
  /** An award the member won. */
  z.object({
    kind: z.literal("award"),
    ...Base,
    awardId: z.string().min(1).max(40),
    name: z.string().max(60),
    valueLabel: z.string().max(60),
  }),
  /** Every award and who took it (the group chapter's finale). */
  z.object({
    kind: z.literal("awards-board"),
    ...Base,
    winners: z
      .array(
        z.object({
          awardId: z.string().min(1).max(40),
          name: z.string().max(60),
          userId: z.string().min(1).max(100),
          valueLabel: z.string().max(60),
        }),
      )
      .max(24),
  }),
  /** The one-line verdict (AI-written, admin-reviewed; archetype tagline fallback). */
  z.object({ kind: z.literal("verdict"), ...Base, text: z.string().min(1).max(320) }),
  /** The closing card — also what the share PNG draws. */
  z.object({
    kind: z.literal("summary"),
    ...Base,
    tiles: z
      .array(z.object({ label: z.string().max(40), value: z.string().max(40) }))
      .min(1)
      .max(6),
    topGames: z.array(z.string().max(80)).max(5),
    archetypeName: z.string().max(60),
    /** The archetype's id, for its emblem (optional: stories frozen before it have none). */
    archetypeId: z.string().min(1).max(40).optional(),
    /** The box back: the year as a game box's data (optional: older stories have none). */
    box: WrappedBoxSchema.optional(),
  }),
]);
export type WrappedSlide = z.infer<typeof WrappedSlideSchema>;
export type WrappedSlideKind = WrappedSlide["kind"];

/** Who a slide names — resolved once at build, frozen with the story. */
export const WrappedPersonSchema = z.object({
  name: z.string().max(200),
  image: z.string().max(2000).nullable(),
});
export type WrappedPerson = z.infer<typeof WrappedPersonSchema>;

export const WrappedStorySchema = z.object({
  year: z.number().int().min(2000).max(2100),
  userId: z.string().min(1),
  /** Accent for the player (the member's own profile accent when set). */
  accentHex: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable(),
  slides: z.array(WrappedSlideSchema).min(1).max(80),
  players: z.record(z.string(), WrappedPersonSchema),
  /** Game titles for every slug a slide names. */
  games: z.record(z.string(), z.object({ title: z.string().max(200) })),
});
export type WrappedStory = z.infer<typeof WrappedStorySchema>;

export const WrappedPeriodSchema = z.object({
  year: z.number().int().min(2000).max(2100),
  start: DateKeySchema,
  end: DateKeySchema,
});
export type WrappedPeriod = z.infer<typeof WrappedPeriodSchema>;

export const WrappedEditionStatusSchema = z.enum(["draft", "published", "retracted"]);
export type WrappedEditionStatus = z.infer<typeof WrappedEditionStatusSchema>;

// ── Member API ─────────────────────────────────────────────────────────

/** GET /api/wrapped — the published editions the viewer has a story in. */
export const WrappedIndexResponseSchema = z.object({
  editions: z.array(
    z.object({
      year: z.number().int(),
      finished: z.boolean(),
    }),
  ),
});
export type WrappedIndexResponse = z.infer<typeof WrappedIndexResponseSchema>;

/** GET /api/wrapped/:year — the viewer's own story (and the group chapter inside it). */
export const WrappedStoryResponseSchema = z.object({
  story: WrappedStorySchema,
  /** Slide index the viewer got to last time (resume point). */
  lastSlide: z.number().int().min(0),
  finished: z.boolean(),
});
export type WrappedStoryResponse = z.infer<typeof WrappedStoryResponseSchema>;

/** POST /api/wrapped/:year/progress */
export const WrappedProgressBodySchema = z.object({
  slide: z.number().int().min(0).max(200),
  finished: z.boolean().optional(),
  shared: z.boolean().optional(),
});
export type WrappedProgressBody = z.infer<typeof WrappedProgressBodySchema>;

export const WrappedOkResponseSchema = z.object({ ok: z.literal(true) });
export type WrappedOkResponse = z.infer<typeof WrappedOkResponseSchema>;

// ── Admin API ──────────────────────────────────────────────────────────

export const WrappedEditionSummarySchema = z.object({
  id: z.number().int(),
  year: z.number().int(),
  start: DateKeySchema,
  end: DateKeySchema,
  status: WrappedEditionStatusSchema,
  computedAt: z.string(),
  publishedAt: z.string().nullable(),
  stories: z.number().int().min(0),
  seen: z.number().int().min(0),
  finished: z.number().int().min(0),
});
export type WrappedEditionSummary = z.infer<typeof WrappedEditionSummarySchema>;

export const WrappedAdminMemberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  image: z.string().nullable(),
  slides: z.number().int(),
  archetype: z.string(),
  awards: z.array(z.string()),
  verdict: z.string().nullable(),
  verdictEdited: z.boolean(),
  seenAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  /** Cards the admin added back or took out by hand. */
  cardsAdded: z.number().int().min(0),
  cardsRemoved: z.number().int().min(0),
});
export type WrappedAdminMember = z.infer<typeof WrappedAdminMemberSchema>;

export const WrappedAdminResponseSchema = z.object({
  editions: z.array(WrappedEditionSummarySchema),
  /** Members of the newest edition (draft or published). */
  members: z.array(WrappedAdminMemberSchema),
  /** Whether an AI provider is configured for verdicts. */
  aiAvailable: z.boolean(),
});
export type WrappedAdminResponse = z.infer<typeof WrappedAdminResponseSchema>;

export const WrappedBuildBodySchema = z.object({
  year: z.number().int().min(2020).max(2100),
  /** Inclusive last day counted; nights after it belong to next year's edition. */
  end: DateKeySchema,
  /** Write AI verdicts for members without an edited one. */
  verdicts: z.boolean().default(true),
});
export type WrappedBuildBody = z.infer<typeof WrappedBuildBodySchema>;

export const WrappedVerdictBodySchema = z.object({
  /** A hand-written verdict, or null to have the AI write it again. */
  text: z.string().trim().min(1).max(320).nullable(),
});
export type WrappedVerdictBody = z.infer<typeof WrappedVerdictBodySchema>;

export const WrappedAdminPreviewResponseSchema = z.object({ story: WrappedStorySchema });
export type WrappedAdminPreviewResponse = z.infer<typeof WrappedAdminPreviewResponseSchema>;

/** One personal card a member's story could tell. */
export const WrappedAdminCardSchema = z.object({
  slide: WrappedSlideSchema,
  /** In the story now. */
  included: z.boolean(),
  /** Kept by the automatic cut (so "included" differing from it is a hand edit). */
  automatic: z.boolean(),
});
export type WrappedAdminCard = z.infer<typeof WrappedAdminCardSchema>;

/** GET /api/admin/wrapped/:year/cards/:userId — every card, kept and cut. */
export const WrappedAdminCardsResponseSchema = z.object({
  /** The story as it stands (people and games every card names). */
  story: WrappedStorySchema,
  cards: z.array(WrappedAdminCardSchema),
  /** False once published: retract to change cards. */
  editable: z.boolean(),
});
export type WrappedAdminCardsResponse = z.infer<typeof WrappedAdminCardsResponseSchema>;

/** POST /api/admin/wrapped/:year/cards/:userId — put one card in or take it out. */
export const WrappedCardBodySchema = z.object({
  id: z.string().min(1).max(64),
  on: z.boolean(),
});
export type WrappedCardBody = z.infer<typeof WrappedCardBodySchema>;
