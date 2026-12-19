import { z } from "zod";
import { PurchaseSchema } from "../protocol/http/purchases.ts";

// The purchase tracker's single source of truth — a checked-in data module,
// not a database table. The owner hands campaign posts (Kickstarter /
// Gamefound updates, shipping notices) to a Claude session, which folds them
// into `PURCHASES` below; typecheck + the adjacent coherence test are the
// validators, and git history is the audit trail. The server reads this via
// `purchasesForUser` and nulls the private fields for non-owners.
//
// `packages/web` must NEVER import this module: pledge amounts would ship in
// the client bundle no matter what the API nulls. Server-only consumption is
// what makes owner-only money real.
//
// ── How to fold a campaign post into this file ─────────────────────────
// 0. For Gamefound campaigns, skip the pasting: run
//    `npx tsx scripts/gamefound-dump.ts <campaign URL>` and read
//    `gamefound-dumps/<slug>/updates.md` plus its `images/` (the
//    infographics carry half the information). Pledge details stay manual —
//    they're auth-gated.
// 1. Find the purchase by `id` or `title` (the owner names it alongside the
//    post). New purchase: short kebab `id`, `userId` copied from that owner's
//    existing entries, `kind` = crowdfunding (Kickstarter/Gamefound pledge)
//    or retail (shop preorder), `currency` = what the pledge was billed in
//    with money in its minor units (cents), `slug` only when the game
//    already exists in the catalog. `title` records the full pledge wording;
//    `shortTitle` is the clean overview name shown on cards ("Frosthaven",
//    "RPG Deluxe Box") — keep it unique among the owner's purchases, and
//    for a wave record name WHAT THAT WAVE CONTAINS in the owner's own
//    words, not a codename.
//    When ONE pledge splits into shipping waves, keep one record per wave
//    but give every wave the same `orderGroup` ({ id, title }) and the same
//    `currency` — the UI folds them into a single card.
// 2. Append ONE event per distinct fact the post states: `occurredOn` = the
//    post's own date (YYYY-MM-DD; ask the owner if the post doesn't say),
//    `type` ∈ status-change | campaign-update | shipping-notice | delay |
//    note, `title` ≤ 140 chars headline, `details` a 1–3 sentence neutral
//    summary of ONLY what the post says, `sourceUrl` when a link was given.
//    Event ids run `<purchaseId>-e<NN>` sequentially; keep each `events`
//    array ascending by `occurredOn`.
// 3. A pipeline move updates `status` AND adds a `status-change` event;
//    delivery also sets `deliveredOn`.
// 4. A new timeline promise updates `currentEtaMonth` only — NEVER touch
//    `originalEtaMonth` after creation (it exists purely for slip tracking).
// 5. Verify: `pnpm --filter @boardgames/core test` + `pnpm typecheck`.

/** The checked-in shape: the wire `Purchase` plus owner attribution. */
export const PurchaseRecordSchema = PurchaseSchema.extend({
  userId: z.string().min(1),
});
export type PurchaseRecord = z.infer<typeof PurchaseRecordSchema>;

export const PURCHASES: readonly PurchaseRecord[] = [
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "slay-the-spire-downfall",
    title: "Slay the Spire: Downfall — Collector's Bundle",
    shortTitle: "Slay the Spire: Downfall",
    orderGroup: null,
    slug: "slay-the-spire",
    kind: "crowdfunding",
    status: "production",
    platform: "Gamefound",
    campaignUrl:
      "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall",
    pledgeManagerUrl:
      "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/yourpledge",
    // First shipping timeline stated by the campaign (Update #2): fulfillment
    // starts April 2027 for regular pledges. Update #3 (Oct 8 '26) moved main
    // fulfillment to July 2027.
    originalEtaMonth: "2027-04",
    currentEtaMonth: "2027-07",
    pledgedOn: "2026-05-29",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 31892, // $268.00 bundle + $50.92 tax, paid
    shippingCents: null, // charged later — prices land on Gamefound Dec 2026
    note:
      "Pledge 1707349G — Collector's Bundle ($268.00 + $50.92 tax, paid): Slay the Spire " +
      "Collector's Edition + Downfall Collector's Edition + Downfall Campaign Exclusives, all " +
      "English. Shipping is charged separately once prices land (Dec 2026); orders lock " +
      "Jan–Feb 2027. Not switched to Early Shipping (that variant ships the base-game CE from " +
      "October 2026, bundle price $278); a second Early Shipping wave for the base-game CE " +
      "and Sleeves for Everything Else was announced Nov 20 with no date, not before Christmas.",
    events: [
      {
        id: "slay-the-spire-downfall-e01",
        occurredOn: "2026-07-07",
        type: "campaign-update",
        title: "Late pledges open on Gamefound",
        details:
          "The Kickstarter campaign continues on Gamefound: new backers can join, returning " +
          "backers can change orders, pick a language and pay regional taxes/VAT. Shipping gets " +
          "charged later, in the Pledge Manager phase. A pledge comparison table was published, " +
          "and the Cart of Preparation became selectable wherever a Bag of Preparation is in a " +
          "pledge.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/1",
      },
      {
        id: "slay-the-spire-downfall-e02",
        occurredOn: "2026-09-01",
        type: "campaign-update",
        title: "Pledge Manager open — fulfillment starts April 2027",
        details:
          "Shipping addresses are being collected now. Timeline: shipping prices land on " +
          "Gamefound in December 2026 (log in then to pay), orders lock January/February 2027, " +
          "fulfillment starts April 2027. Downfall demos at PAX West (Sep 4–7), Essen Spiel, " +
          "BGG Con and PAX Unplugged.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/2",
      },
      {
        id: "slay-the-spire-downfall-e03",
        occurredOn: "2026-09-01",
        type: "note",
        title: "Early Shipping option for the base game (October 2026)",
        details:
          "The base-game Collector's Edition can switch to Early Shipping (English only, ships " +
          "from October 2026; bundle variant $278). Downfall and the exclusives are excluded " +
          "and would still arrive in the main wave — this pledge stays on the regular " +
          "April 2027 timeline.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/2",
      },
      {
        id: "slay-the-spire-downfall-e04",
        occurredOn: "2026-10-08",
        type: "delay",
        title: "Main fulfillment delayed three months — now July 2027",
        details:
          "Production is close to starting, but details like the acrylic token colour and " +
          "syncing every card across languages need more time; with Chinese New Year adding " +
          "a month, main fulfillment moves from April to July 2027. Sleeves for Everything " +
          "Else joined the base-game Collector's Edition as an Early Shipping option (orders " +
          "before Oct 15 ship the week after); exclusives stay in the main wave. A first look " +
          "at the Hexadie was shared.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/3",
      },
      {
        id: "slay-the-spire-downfall-e05",
        occurredOn: "2026-11-03",
        type: "campaign-update",
        title: "$10 million pledged; Early Shipping going out region by region",
        details:
          "Early Shipping (not this pledge) is underway: Canada done, UK nearly done, half of " +
          "Europe shipped with the rest this week, the US, Australia, Asia and elsewhere " +
          "starting this week. 4th-printing base games come with 500 improved art sleeves. " +
          "Nothing changes for the main wave, still July 2027.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/4",
      },
      {
        id: "slay-the-spire-downfall-e06",
        occurredOn: "2026-11-20",
        type: "campaign-update",
        title: "Early Shipping nearly done — US, Canada, UK complete; Europe 95%",
        details:
          "Early Shipping (not this pledge): US, Canada and the UK complete, Europe, Asia and " +
          "the rest of the world 95% done, Australia delayed and just started. The US East " +
          "Coast hub sent no tracking emails; info@contentiongames.com helps. Nothing about " +
          "the main wave or shipping prices.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/5",
      },
      {
        id: "slay-the-spire-downfall-e07",
        occurredOn: "2026-11-20",
        type: "note",
        title: "Second Early Shipping wave coming — date unknown, not before Christmas",
        details:
          "Another Early Shipping wave for the base-game Collector's Edition and Sleeves for " +
          "Everything Else is planned; items can be switched to Early Shipping now. No date " +
          "yet, and it is not expected to arrive by Christmas.",
        sourceUrl:
          "https://gamefound.com/en/projects/contention-games/slay-the-spire-the-board-game---downfall/updates/5",
      },
    ],
  },
  // One Gamefound pledge (063695A), split into its two shipping waves so
  // each carries an honest pipeline status.
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "old-kings-crown-quick-delivery",
    title: "The Old King's Crown — Base Game (Quick Delivery)",
    shortTitle: "Old King's Crown Base",
    orderGroup: { id: "old-kings-crown", title: "Old King's Crown" },
    slug: "the-old-kings-crown",
    kind: "crowdfunding",
    status: "delivered",
    platform: "Gamefound",
    campaignUrl: "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown",
    pledgeManagerUrl:
      "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/yourpledge",
    // Campaign promise for English Quick Delivery was "approx May 2026";
    // the EU wave landed early-to-mid June.
    originalEtaMonth: "2026-05",
    currentEtaMonth: "2026-06",
    pledgedOn: "2026-03-28",
    deliveredOn: "2026-06-15", // approximate — EU wave, exact arrival day not recorded
    currency: "GBP",
    pledgeCents: 6188, // £52.00 + £9.88 tax, paid
    shippingCents: null, // paid separately via the pledge manager; amount not recorded
    note:
      'Pledge 063695A, wave 1 of 2 (order shows "partially shipped"): The Old King\'s Crown ' +
      "base game, 2nd printing, English, Quick Delivery. £52.00 + £9.88 tax, paid; " +
      "quick-delivery shipping was charged separately in the pledge manager (April 2026). " +
      "Arrived ~mid-June 2026 with the EU wave (exact date approximate).",
    events: [
      {
        id: "old-kings-crown-quick-delivery-e01",
        occurredOn: "2026-03-31",
        type: "status-change",
        title: "Campaign closed — quick-delivery copies already on the water",
        details:
          "The campaign ended with English Quick Delivery base games pre-printed and on boats " +
          "to regional fulfilment hubs; fulfilment promised for May–June 2026.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/14",
      },
      {
        id: "old-kings-crown-quick-delivery-e02",
        occurredOn: "2026-04-20",
        type: "campaign-update",
        title: "Pledge manager live — quick-delivery addresses due by April 29",
        details:
          "The pledge manager opened (after a three-day tax-calculation delay). Quick Delivery " +
          "backers had to submit address and pay shipping by April 29 to avoid delays; orders " +
          'with add-ons would show as "partially shipped" once the base game leaves the hub.',
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/17",
      },
      {
        id: "old-kings-crown-quick-delivery-e03",
        occurredOn: "2026-05-26",
        type: "shipping-notice",
        title: "EU fulfilment underway via Spiral Galaxy",
        details:
          "Games reached all fulfilment hubs; UK and EU copies (Spiral Galaxy) shipping that " +
          "week and the next.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/19",
      },
      {
        id: "old-kings-crown-quick-delivery-e04",
        occurredOn: "2026-06-10",
        type: "status-change",
        title: "All EU orders shipped — copy arrived shortly after",
        details:
          "Every EU/UK order with an on-time survey had left the fulfilment centre; the copy " +
          "arrived in the days after (US and Asia waves ran later, into July–August).",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/20",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "old-kings-crown-all-in",
    title: "The Old King's Crown — All-In Add-on Bundle",
    shortTitle: "Old King's Crown Add-ons",
    orderGroup: { id: "old-kings-crown", title: "Old King's Crown" },
    slug: "the-old-kings-crown",
    kind: "crowdfunding",
    status: "production",
    platform: "Gamefound",
    campaignUrl: "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown",
    pledgeManagerUrl:
      "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/yourpledge",
    // All expansions/add-ons were pitched for Q2 2027 during the campaign
    // (the pre-campaign teaser said Q1 2027, but Q2 was the promise at
    // pledge time). Update 26 (2026-12-15) moved the whole wave to 2028
    // without naming a month; 2028-01 is the earliest that reading allows.
    originalEtaMonth: "2027-04",
    currentEtaMonth: "2028-01",
    pledgedOn: "2026-03-28",
    deliveredOn: null,
    currency: "GBP",
    pledgeCents: 19040, // £160.00 + £30.40 tax, paid
    shippingCents: null, // charged just before the add-on wave ships (2028)
    note:
      "Pledge 063695A, wave 2 of 2: Waking Kingdom expansion (renamed Wild Kingdom reprint), " +
      "NEW Songs of Home expansion (+ Golden Ship metal coin gift), Annulet standalone game + " +
      "its metal coins, enamel lore & wooden pieces upgrade, metal influence tokens & cloth " +
      "bag, art print pack, and three sleeve packs — all English. £160.00 + £30.40 tax, paid; " +
      "wave-2 shipping is charged just before dispatch (2028, after the Dec 2026 delay). " +
      "Pledge manager stays open for additions; no closing date set yet.",
    events: [
      {
        id: "old-kings-crown-all-in-e01",
        occurredOn: "2026-03-04",
        type: "campaign-update",
        title: "Funded on day one — add-on wave set for Q2 2027",
        details:
          "The campaign funded within a day and passed the first Kickstarter's total. All " +
          "expansions and add-ons (Songs of Home, Waking Kingdom, Annulet, upgrades) were " +
          "scheduled to deliver together in Q2 2027.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/5",
      },
      {
        id: "old-kings-crown-all-in-e02",
        occurredOn: "2026-03-31",
        type: "status-change",
        title: "Campaign closed — Songs of Home & Annulet into full development",
        details:
          "Campaign ended March 31 with monthly progress updates promised. Songs of Home and " +
          "Annulet entered their main development stretch (balancing, art, playtesting) ahead " +
          "of manufacturing.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/14",
      },
      {
        id: "old-kings-crown-all-in-e03",
        occurredOn: "2026-04-20",
        type: "campaign-update",
        title: "Pledge manager live — open for wave-2 additions until ~end of 2026",
        details:
          "Add-ons can still be added at campaign prices until final production quantities " +
          "lock with the manufacturer; addresses stay editable until the 2027 content reaches " +
          "fulfilment centres.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/17",
      },
      {
        id: "old-kings-crown-all-in-e04",
        occurredOn: "2026-08-13",
        type: "campaign-update",
        title: "Development on track — Gen Con showcase, fulfilment partners under review",
        details:
          "Songs of Home and an expanded Annulet were demoed as prototypes at Gen Con 2026; a " +
          "Tabletop Simulator preview of new Kingdom Cards is out via Discord. After the slow " +
          "US/Asia quick-delivery experience, the team is reviewing fulfilment partners for " +
          "the 2027 wave.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/23",
      },
      {
        id: "old-kings-crown-all-in-e05",
        occurredOn: "2026-09-18",
        type: "campaign-update",
        title: "Songs of Home development continues — first new Kingdom Cards revealed",
        details:
          "Four new Songs of Home Kingdom Cards (Lord of Relics, Dust-Drowned Hall, House of " +
          "the Hidden Eaves, Restless Cartographers) and a Council of Secrets were previewed, " +
          "all still subject to change; a public Tabletop Simulator build is on Discord. A " +
          '"BIG" Annulet update is next; no change to the 2027 add-on wave.',
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/24",
      },
      {
        id: "old-kings-crown-all-in-e06",
        occurredOn: "2026-10-30",
        type: "campaign-update",
        title: "Non-English base games shipping; Annulet reveal pushed to next month",
        details:
          "Campaign copies in Spanish, French, Czech and Polish are delivering Oct–Nov; late " +
          "pledges of any language arrive next year with the expansions, Annulet and upgrades. " +
          "New Wandering/Abundance art and a playable Abundance build are on Discord; the " +
          "Annulet and Songs of Home update moves to next month, with no change to the 2027 wave.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/25",
      },
      {
        id: "old-kings-crown-all-in-e07",
        occurredOn: "2026-12-15",
        type: "delay",
        title: "Add-on wave delayed from 2027 to 2028",
        details:
          "Songs of Home, the Waking Kingdom, Annulets and the cosmetic upgrades now deliver in " +
          "2028, not 2027, to finish balancing, art, materials, translations and leave room for " +
          "manufacturing and shipping delays. No month was given.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/26",
      },
      {
        id: "old-kings-crown-all-in-e08",
        occurredOn: "2026-12-15",
        type: "campaign-update",
        title: "Annulet grows into Annulets — five games, bigger box, no extra cost",
        details:
          "Annulet becomes Annulets: five 2–4 player games (two with solo modes) sharing core " +
          "components, with an expanded cloth board, a bespoke insert and a Root/Arcs-sized box, " +
          "at the original pledge price. Songs of Home gains per-faction mercenary decks in the " +
          "City over the Sea and more Kingdom Cards than the campaign promised.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/26",
      },
      {
        id: "old-kings-crown-all-in-e09",
        occurredOn: "2026-12-15",
        type: "note",
        title: "Pledge manager stays open longer — no closing date yet",
        details:
          "With the new timeline the pledge manager stays open with no set closing date; " +
          "reminders and advance notice will come before the final file submission.",
        sourceUrl:
          "https://gamefound.com/en/projects/eerie-idol-games/the-old-kings-crown/updates/26",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "ark-nova-3dition",
    title: "Ark Nova 3Dition — Elephant Pledge (Sundrop)",
    shortTitle: "Ark Nova 3Dition",
    orderGroup: null,
    slug: "ark-nova",
    kind: "crowdfunding",
    status: "production",
    platform: "Gamefound",
    campaignUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova",
    pledgeManagerUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/yourpledge",
    // The timeline standing at pledge time (Nov '25 update): shipping
    // Sep–Oct '26, worldwide fulfilment Oct '26. The July '26 per-component
    // timeline moved every component to "start fulfilment end of 2026"; the
    // Nov '26 timetable (#36) moves every row, Sundrop included, to Q1 '27
    // (a quarter reads as its first month).
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2027-01",
    pledgedOn: "2026-03-29",
    deliveredOn: null,
    currency: "EUR",
    pledgeCents: 40460, // €320.00 + €60.80 tax (Elephant Sundrop) + €10 + €1.90 (Map Ability PROMOs) + €10 + €1.90 (Arcade promo), paid
    shippingCents: null, // charged once the pledge manager opens (not open yet)
    note:
      "Pledge 2130547W (late pledge — the campaign ran Aug 19–Sep 19 2025): Elephant Pledge " +
      "in Sundrop (€320.00 + €60.80 tax) = everything in 3D (Big Box 1 with 40 special " +
      "buildings + Big Box 2 with 200 enclosures/kiosks/pavilions), acrylic tiles set (incl. " +
      "3D coffee mug), 4 deluxe playerboards + action tiles, 82 metal coins, 350 custom " +
      "sleeves, 2 stitched playmats, 2× BGA map sets. Plus add-ons: Map Ability PROMOs " +
      "(€10.00 + €1.90 — the upgraded 5-building pack) and the 3D Arcade promo building & " +
      "card (€10.00 + €1.90); both get Sundrop free with a Sundrop main pledge. Total paid " +
      "€404.60. NOTE: 3Dition contains NO base game — the retail copy is required. Shipping " +
      "is charged in the pledge manager, which opens once the Sundrop samples are shown " +
      '("in just a few weeks" as of Nov 6 2026).',
    events: [
      {
        id: "ark-nova-3dition-e01",
        occurredOn: "2025-09-19",
        type: "status-change",
        title: "Campaign closed at €2M+ with 11,000+ backers",
        details:
          "The Gamefound-exclusive campaign ended via the Endgame phase as the most-funded " +
          "German board game crowdfunding campaign ever (and 2025's 2nd biggest board game " +
          "campaign overall).",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/24",
      },
      {
        id: "ark-nova-3dition-e02",
        occurredOn: "2025-11-07",
        type: "campaign-update",
        title: "Late pledge opens — production timeline set",
        details:
          "Miniature molds started manufacturing in October '25 (the production bottleneck); " +
          "plan: manufacturing Jan–Aug '26, shipping Sep–Oct '26, worldwide fulfilment " +
          "Oct '26. The Map Ability promo pack gained two extra buildings (free for existing " +
          "backers). Pledge manager to follow later for shipping and addresses.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/25",
      },
      {
        id: "ark-nova-3dition-e03",
        occurredOn: "2026-03-30",
        type: "campaign-update",
        title: "Mold tooling nearly complete",
        details:
          "Post-Chinese-New-Year production at full speed: the tooling design phase is nearly " +
          "done with actual mold production starting on schedule; coin design advanced and " +
          "deluxe player boards iterating.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/28",
      },
      {
        id: "ark-nova-3dition-e04",
        occurredOn: "2026-07-01",
        type: "delay",
        title: "Fulfilment slips to end of 2026",
        details:
          "The new per-component timeline shows every component (sleeves furthest along, " +
          "coins and coffee cup furthest behind) starting fulfilment at the end of 2026 " +
          'instead of October — "quality over speed", with miniature molds the bottleneck.',
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/31",
      },
      {
        id: "ark-nova-3dition-e05",
        occurredOn: "2026-08-02",
        type: "campaign-update",
        title: "Association board approved, arcade cards done in 17 languages",
        details:
          "Milestones completing weekly; the box layout is being finalized from the first " +
          "serial test run to lock packaging weights and dimensions per pledge tier.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/32",
      },
      {
        id: "ark-nova-3dition-e06",
        occurredOn: "2026-09-03",
        type: "campaign-update",
        title: "Miniature tooling due this month; three components clear tool production",
        details:
          "The manufacturer expects the 3D-miniature tools — the stated bottleneck — finished " +
          "this month, with the first pre-mass-production minis shown at Essen SPIEL 2026 " +
          "(booth 3N410). Against July's table, prototype release is now done for the " +
          "miniatures, arcade promo, acrylic tiles, BGA maps and deluxe player board, and " +
          "tool production for sleeves, neoprene maps and the arcade promo; coins and the " +
          "coffee cup are still in prototyping, with coin colours and the mug's green not " +
          "final. Every component still starts fulfilment at the end of 2026 and nothing has " +
          "entered series production.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/33",
      },
      {
        id: "ark-nova-3dition-e07",
        occurredOn: "2026-09-16",
        type: "campaign-update",
        title: "Backer-only Ark Nova base game deal at Essen SPIEL; tiger coin sampled",
        details:
          "Backers can reserve the Ark Nova base game (German or English, signed on request) " +
          "for €45 incl. tax at the Essen SPIEL booth (3N410) by emailing info@kekpop.com, " +
          "plus a small gift for every backer who drops by. The tiger metal coin sample " +
          "arrived (small font fixes on the 1 and 20 already addressed); playmats, the first " +
          "finished item, still ship bundled with everything else.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/34",
      },
      {
        id: "ark-nova-3dition-e08",
        occurredOn: "2026-10-06",
        type: "campaign-update",
        title: "Tooling finished — final-colour samples at Essen, pledge manager after",
        details:
          "All tools were finished at the end of September, the hardest and slowest part. " +
          "EASTAR promised T1 production samples in final colours for Essen SPIEL 2026 " +
          "(hall 3, N410), shown in the post-Essen update, which is also when the pledge " +
          "manager opens to lock in shipping addresses. No change to the fulfilment date.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/35",
      },
      {
        id: "ark-nova-3dition-e09",
        occurredOn: "2026-11-06",
        type: "delay",
        title: "Fulfilment slips to Q1 2027; pledge manager waits for Sundrop samples",
        details:
          "Three parts are still open: the Big Box 1 inlay, Sundrop tested on the final " +
          "miniatures, and the deluxe player boards. The new timetable has every component " +
          "in series production with fulfilment starting Q1 '27. The pledge manager opens " +
          "in a few weeks, after the Sundrop samples are shown, and the coffee break token " +
          "gains weight as a free upgrade.",
        sourceUrl: "https://gamefound.com/en/projects/kekpop-spiele/ark-nova/updates/36",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "brass-pittsburgh",
    title: "Brass Collector's Bundle (Pittsburgh + Birmingham + Lancashire) + Iron Coins 100",
    shortTitle: "Brass Bundle",
    orderGroup: null,
    slug: "brass-pittsburgh",
    kind: "crowdfunding",
    status: "production",
    platform: "Gamefound",
    campaignUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh",
    pledgeManagerUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/yourpledge",
    // First post-campaign timeline (May '26, #35, unchanged through July):
    // Production Aug '26 → Freight Jan '27 → Fulfilment May '27. The
    // Aug 14 '26 update moved fulfilment to July 2027 (solo-mode dev time).
    originalEtaMonth: "2027-05",
    currentEtaMonth: "2027-07",
    pledgedOn: "2026-03-25",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 53550, // $350.00 bundle + $66.50 tax + $100.00 Iron Coins 100 + $19.00 tax, paid
    shippingCents: null, // settled in Gamefound after the pledge manager closed Nov 30, 2026; not recorded
    note:
      "Pledge 166560Z: Brass Collector's Bundle ($350.00 + $66.50 tax, paid) = Pittsburgh CE " +
      "(Steel Mill cover) + Birmingham CE + Lancashire CE, plus Iron Coins 100 ($100.00 + " +
      "$19.00 tax) — no storage box, uses the CE cash carriage. Backed on day 2 of the live " +
      "campaign, so every stretch goal applies (numbered CE boxes, hardwood money, birch " +
      "hardwood tokens, dual-layer NoGlare boards) and the Pittsburgh CE includes the 20-print " +
      "Curated Artfolio (live-campaign backers only). The pledge manager closed Nov 30, 2026 " +
      "(order locked; address and shipping payment still editable in Gamefound). CEs are " +
      "campaign/Roxley-direct exclusive.",
    events: [
      {
        id: "brass-pittsburgh-e01",
        occurredOn: "2026-04-18",
        type: "status-change",
        title: "Campaign closed after a 5-day Endgame",
        details:
          "Set to close April 13, the campaign ran on through Gamefound's Endgame extensions " +
          "until April 18, past $4M. Final unlocks landed along the way: numbered CE boxes and " +
          "the full 20-print Curated Artfolio with cloth-wrapped gold-foil hardcover. Late " +
          "pledge and pledge manager to follow.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/34",
      },
      {
        id: "brass-pittsburgh-e02",
        occurredOn: "2026-05-07",
        type: "campaign-update",
        title: "First production timeline — fulfilment May 2027",
        details:
          "The standing plan: Production August 2026 → Freight January 2027 → Fulfilment " +
          "May 2027. Development at 85% (Pittsburgh solo mode and Birmingham 2P still in " +
          "testing); pledge manager tentatively May 26, later moved to early July.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/35",
      },
      {
        id: "brass-pittsburgh-e03",
        occurredOn: "2026-07-03",
        type: "campaign-update",
        title: "Pledge manager opens July 6 — survey deadline August 31",
        details:
          "Confirm the pledge, add add-ons, and pay the remaining balance, shipping and taxes " +
          "at submit; nothing ships until fulfilment in 2027. Refunds run at 90% until the " +
          "pledge manager closes. The deadline was later extended to November 30.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/39",
      },
      {
        id: "brass-pittsburgh-e04",
        occurredOn: "2026-08-14",
        type: "delay",
        title: "Timeline slips a quarter — fulfilment now July 2027",
        details:
          "Pittsburgh's late-added solo mode (~60% through design and testing) needs more " +
          "development time, moving everything back: freight January → April 2027, fulfilment " +
          "May → July 2027. The pledge manager stays open through November 30, 2026, and a " +
          "new Iron Coins 200 set (adds 50 and 500 denominations) joined the add-ons.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/43",
      },
      {
        id: "brass-pittsburgh-e05",
        occurredOn: "2026-08-26",
        type: "campaign-update",
        title: "Multiplayer complete, solo mode in design — manufacturing not started",
        details:
          "Latest chart: development 94% (multiplayer done, solo ongoing), art & graphic " +
          "design 90% (solo cards/rulebooks remain), prepress 70% (final coin and clay " +
          "samples ordered; Lancashire and Birmingham in final proofing), manufacturing 0%.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/44",
      },
      {
        id: "brass-pittsburgh-e06",
        occurredOn: "2026-09-07",
        type: "delay",
        title: "Production start slips to September — freight and fulfilment unchanged",
        details:
          "The progress chart moves production from August to September 2026 (manufacturing " +
          "still 0%) while keeping freight April 2027 and fulfilment summer 2027. Solo mode " +
          "is in fine-tuning with a new playtest round; development 95%, art 91%, prepress " +
          "72% with coin molds completed and a sample shipment in transit.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/45",
      },
      {
        id: "brass-pittsburgh-e07",
        occurredOn: "2026-09-25",
        type: "campaign-update",
        title: "Scam warning; solo mode into final balancing, coin molds revised",
        details:
          'Someone posing as Roxley offered a "mystery box" via Telegram in the comments — ' +
          "real Roxley accounts carry a Creator badge and never move rewards off-platform. " +
          "Development 96% (solo mode into its final balancing round), art 93% (solo " +
          "rulebook with playtesters), prepress 75% (translations; second coin-mold revision " +
          "done, coin and foil-box samples awaited). Manufacturing still 0%.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/46",
      },
      {
        id: "brass-pittsburgh-e08",
        occurredOn: "2026-10-09",
        type: "campaign-update",
        title: "Solo expansion Wildcat V Titan revealed; prepress at 80%",
        details:
          "The solo mode is a full single-player expansion in every edition: 4 double-sided " +
          "Titan cards, 20 Phase cards, 12 Headline cards and a reference leaflet; BGA " +
          "implementation is nearly done for final balancing and the rulebook is in editing. " +
          "Chart: development 97%, art 95%, prepress 80% (coin and clay packaging samples " +
          "nearly all approved), manufacturing 0% — still production Sep 2026, freight " +
          "April 2027, fulfilment summer 2027.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/47",
      },
      {
        id: "brass-pittsburgh-e09",
        occurredOn: "2026-10-22",
        type: "campaign-update",
        title: "Multiplayer balancing finished; solo balancing on BGA",
        details:
          "Pittsburgh's multiplayer balance is final after a month on version 51. Wildcat V " +
          "Titan is being balanced on BGA by the playtesters while the Titan cards' wording " +
          "is tightened, with the solo rulebook hoped for in the next update.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/48",
      },
      {
        id: "brass-pittsburgh-e10",
        occurredOn: "2026-11-04",
        type: "campaign-update",
        title: "Pledge manager closes Nov 30 — art complete, manufacturing still 0%",
        details:
          "Orders lock on November 30 (stretch pay closes too); after that only the address " +
          "can change, by hand. Chart: development 99% (final solo balance), art complete, " +
          "prepress 86% (solo rulebook in final review, iron coin boxes approved, coin " +
          "revisions pending), manufacturing 0%. Timeline unchanged: production Sep 2026, " +
          "freight April 2027, fulfilment summer 2027.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/49",
      },
      {
        id: "brass-pittsburgh-e11",
        occurredOn: "2026-11-19",
        type: "campaign-update",
        title: "Last call before the Nov 30 close — prepress 89%, coin samples pending",
        details:
          "Final reminder to confirm the order, address and shipping before November 30; " +
          "solo mode is in every edition and leftover Iron Coins will sell on Roxley's site " +
          "later. Chart: pledge manager 82%, development 99%, prepress 89% (awaiting final " +
          "coin samples for a few denominations), manufacturing 0%.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/50",
      },
      {
        id: "brass-pittsburgh-e12",
        occurredOn: "2026-12-10",
        type: "campaign-update",
        title: "Pledge manager closed — all files but the solo items submitted",
        details:
          "Orders are locked; the address can still change and unpaid shipping still be paid " +
          "in Gamefound. Chart: prepress 92% — every coin denomination and box approved, all " +
          "final files except the solo-mode items submitted, awaiting pre-production copies; " +
          "manufacturing 0%. Timeline unchanged (fulfilment summer 2027); updates now every " +
          "three weeks.",
        sourceUrl: "https://gamefound.com/en/projects/roxley/brass-pittsburgh/updates/51",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "roma-xli",
    title: 'Roma XLI — "Everything!" Dark Cities Bundle',
    shortTitle: "Roma XLI",
    orderGroup: null,
    slug: "roma-xli",
    kind: "crowdfunding",
    status: "shipping",
    platform: "Kickstarter",
    campaignUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game",
    pledgeManagerUrl: "https://www.allplay.com/pledge-manager",
    // The Kickstarter pledge itself promised "Estimated delivery Nov 2026";
    // the Aug 25 '26 update still estimates October/November delivery. The
    // Oct 15 update had the EU ship reaching the warehouse Nov 22; the
    // creator's pinned comment of ~Nov 20 moved that to Nov 30 (OOCL
    // Portugal to Germany), with receiving, packing and shipping still to
    // follow. Update #11 (Dec 1) still had the EU games short of the
    // warehouse, shipping 2–4 weeks after arrival and everyone served by the
    // end of January; the creator's comment of ~Dec 3 expects EU orders in
    // January — so delivery reads as January 2027.
    originalEtaMonth: "2026-11",
    currentEtaMonth: "2027-01",
    pledgedOn: "2026-03-25",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 22500, // $225.00 "Everything!" reward, collected
    shippingCents: null, // Kickstarter estimated $0 worldwide; taxes/shipping confirm via the AllPlay pledge manager
    note:
      'The "Everything!" reward ($225.00, collected): all six Dark Cities deluxe games — ' +
      "Salem 1692, Tortuga 1667, Deadwood 1876, Bristol 1350, Hollywood 1947 and Roma XLI — " +
      "plus the Kickstarter-exclusive Spoils of War and Bounties of Peace mini-expansion " +
      "boxes and Dark Cities Coaster Set, 2× Index book boxes, and the Mat Maximus mat. " +
      "Campaign funded March 26, 2026 (8,000+ backers). Order, taxes and shipping are " +
      "confirmed via the AllPlay pledge manager (live since Aug 2026, open into 2027); " +
      "address changes go to help@allplay.com. As of mid-December the EU games had not " +
      "yet reached the warehouse; delivery expected January 2027.",
    events: [
      {
        id: "roma-xli-e01",
        occurredOn: "2026-04-02",
        type: "status-change",
        title: "Campaign funded (March 26) — production begins",
        details:
          "Facade Games moved to finalizing design files and the rulebook before mass " +
          "production, aiming to have everything ready for shipping in late summer or early " +
          "fall 2026. Shipping info to be collected in 3–5 months via a pledge manager that " +
          "won't close early.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4652968",
      },
      {
        id: "roma-xli-e02",
        occurredOn: "2026-05-27",
        type: "campaign-update",
        title: "Production underway — files final, first samples in",
        details:
          "All files finalized, the rulebook proofed, and the first production samples of " +
          "final components received; a couple of months of production remained, still on " +
          "plan for late-summer/early-fall shipping readiness.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4702663",
      },
      {
        id: "roma-xli-e03",
        occurredOn: "2026-07-24",
        type: "campaign-update",
        title: "Pledge manager (AllPlay) announced for August 12",
        details:
          "Pledge-manager emails from AllPlay start rolling out August 12 to confirm orders, " +
          "addresses and add-ons. The factory is scheduled to finish producing Roma XLI in " +
          "early September, then everything goes on boats to the fulfilment warehouses.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4753396",
      },
      {
        id: "roma-xli-e04",
        occurredOn: "2026-08-25",
        type: "campaign-update",
        title: "Pledge manager live — delivery estimated Oct/Nov 2026",
        details:
          "Final advance copies arrived from the factory, with production complete in about " +
          "a week and freight to fulfilment centres next. The AllPlay pledge manager is live " +
          "(link retrievable at allplay.com/pledge-manager) and stays open until 2027; " +
          "delivery currently estimated October/November 2026.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4779725",
      },
      {
        id: "roma-xli-e06",
        occurredOn: "2026-09-16",
        type: "delay",
        title: "Factory delays — production finishing in about two weeks, delivery around November",
        details:
          "Creator comment: the factory had some delays and would finish production in about " +
          "two weeks; after ocean freight, everything was estimated to ship to backers around " +
          "November. A later comment (early Oct, date approximate) blamed unexpected delays on " +
          "a few components and said no deliveries before November at the earliest.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/comments",
      },
      {
        id: "roma-xli-e05",
        occurredOn: "2026-10-15",
        type: "status-change",
        title: "Production finished — on the water, EU warehouse arrival ~Nov 22",
        details:
          "The factory finished everything and the games are at sea. Expected warehouse " +
          "arrivals: China Nov 1, Australia Nov 7, Canada Nov 12, USA Nov 18, EU Nov 22, UK " +
          "Dec 5 — with delays likely on at least one ship and receiving, packing and " +
          "shipping still to come after arrival.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4829043",
      },
      {
        id: "roma-xli-e07",
        occurredOn: "2026-10-23",
        type: "note",
        title: "Creator still hoping for Nov/Dec delivery in the UK",
        details:
          "Creator comment, answering whether the UK would slip to Q1 2027: hoping for " +
          "November/December delivery in the UK, with some unknowns still at play.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/comments",
      },
      {
        id: "roma-xli-e08",
        occurredOn: "2026-11-20",
        type: "delay",
        title: "More ocean delays — EU ship (OOCL Portugal) to the German warehouse ~Nov 30",
        details:
          "Pinned creator comment (date approximate): Australia reached its warehouse Nov 13 " +
          "(Aetherworks fulfils); Canada and the EU are due at their warehouses ~Nov 30, the " +
          "EU on the OOCL Portugal to Germany; USA ~Dec 11, UK ~Dec 21. A fuller update and " +
          "possibly ship tracking were promised; address changes go to help@allplay.com.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/comments",
      },
      {
        id: "roma-xli-e09",
        occurredOn: "2026-12-01",
        type: "delay",
        title: "EU games still on the final leg — shipping 2–4 weeks after warehouse arrival",
        details:
          "Update #11: Australia and Asia have arrived and ship within two weeks; Europe and " +
          "Canada are still on their way to the warehouses, with shipping done 2–4 weeks after " +
          "arrival; USA and UK final delivery in January. Everyone should have their order by " +
          "the end of January; next update in a month.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/posts/4865729",
      },
      {
        id: "roma-xli-e10",
        occurredOn: "2026-12-03",
        type: "note",
        title: "Creator: EU orders not at the warehouse yet — expects January arrival",
        details:
          "Creator comment (date approximate): EU orders had not yet reached the warehouse, " +
          "so they are not expected to arrive before January. Asked again ~Dec 13, he had no " +
          "EU news yet.",
        sourceUrl: "https://www.kickstarter.com/projects/facadegames/roma-xli-game/comments",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "hell-of-a-deal",
    title: "Hell of a Deal + Foil Poker Deck dual pack",
    shortTitle: "Hell of a Deal",
    orderGroup: null,
    slug: "hell-of-a-deal",
    kind: "crowdfunding",
    status: "delivered",
    platform: "Kickstarter",
    campaignUrl: "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal",
    pledgeManagerUrl: null, // BackerKit; closed May 15 '26, addresses locked July 18 '26
    // Kickstarter's reward estimate at pledge time: Sep 2026 (the creator's
    // internal goal was July/August). The EU vessel was due in Rotterdam
    // Sep 12 for a ~Sep 28 fulfilment start; the games only reached the
    // fulfilment centre Oct 15 and this order left Meeples' Dronten
    // warehouse Oct 19 (Maersk), delivered Oct 29.
    originalEtaMonth: "2026-09",
    currentEtaMonth: "2026-10",
    pledgedOn: "2026-03-25",
    deliveredOn: "2026-10-29",
    currency: "USD",
    pledgeCents: 8500, // $65.00 base game + $20.00 Deluxe Foil Poker Deck dual pack, collected
    shippingCents: null, // shipping + VAT charged separately via BackerKit; amount not recorded
    note:
      "Base pledge ($65.00): premium 1–9p co-op poker game vs hell's bosses — 52 custom " +
      "11.5g poker chips, 6 neoprene poker mats, custom poker deck, 35 Favor / 16 Curse / " +
      "14 tarot-size Boss cards, wood Temptation tokens, gold-foil box, plus all unlocked " +
      "stretch goals (incl. solo mode and 44 bosses, added late campaign). Add-on: Deluxe " +
      "Foil Poker Deck dual pack ($20.00, gold + red). Total $85.00 collected; shipping and " +
      "VAT went through the BackerKit pledge manager. EU copies fulfil via Meeples " +
      "Distributie (Dronten, NL) — order MF122479, shipped Oct 19 '26 via Maersk 8669301001, delivered by DHL Oct 29 '26.",
    events: [
      {
        id: "hell-of-a-deal-e01",
        occurredOn: "2026-04-11",
        type: "status-change",
        title: "Campaign funded (3,735 backers) — straight to press",
        details:
          "The campaign closed April 10/11 and production started immediately: molds for " +
          "dice, chips and wood components were already underway, with print files at the " +
          "printer within days — aiming at one of the fastest Kickstarter turnarounds.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4660857",
      },
      {
        id: "hell-of-a-deal-e02",
        occurredOn: "2026-04-23",
        type: "campaign-update",
        title: "BackerKit pledge manager opens April 28",
        details:
          "BackerKit collects addresses, shipping fees and VAT. Chips and dice hit press " +
          "first (longest lead times); the box was made deeper so the neoprene mats fit " +
          "rolled inside.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4672316",
      },
      {
        id: "hell-of-a-deal-e03",
        occurredOn: "2026-05-11",
        type: "campaign-update",
        title: "Pledge manager closes early (May 15) — printing done end of May",
        details:
          "The pledge manager and late pledges closed May 15 so regional freight could be " +
          "planned; printing was set to finish by the end of May. Address changes stayed " +
          "possible through June/July.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4687816",
      },
      {
        id: "hell-of-a-deal-e04",
        occurredOn: "2026-06-12",
        type: "delay",
        title: "Box-cover misprint forces a full cover reprint",
        details:
          "Every printed box cover came out with the red frame oversaturated into muddy " +
          "brown, so all covers were reprinted and the booked vessel was cancelled — killing " +
          "the internal early-July goal, though the promised timeline still held. Everything " +
          "inside the box (chips, mats, tray) passed inspection.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4718236",
      },
      {
        id: "hell-of-a-deal-e05",
        occurredOn: "2026-07-27",
        type: "status-change",
        title: "On the water — EU wave via Rotterdam (MeeplesNL)",
        details:
          "After three back-to-back setbacks (cover reprint in 9 days, a 10-day Chinese port " +
          "closure, then getting bumped off the rebooked vessel), games shipped by region: " +
          "US fulfilment from ~Aug 5, Canada in port Aug 20, EU/UK bound for the Netherlands " +
          "with MeeplesNL as the new fulfilment partner. Addresses locked July 18.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4750032",
      },
      {
        id: "hell-of-a-deal-e06",
        occurredOn: "2026-08-14",
        type: "campaign-update",
        title: "US wave delivering — EU vessel due Rotterdam September 12",
        details:
          "US backers are receiving games; Canada ships from ~Aug 27. The EU/UK vessel is " +
          "due in Rotterdam September 12, then about a week to the fulfilment centre and " +
          "orders out days later (~late September). Damaged/missing-part replacements mail " +
          "from end of August; the recommended starting boss lineup was revised (Boatman, " +
          "Brothers Dreadful, Demona, Burnie).",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4771434",
      },
      {
        id: "hell-of-a-deal-e07",
        occurredOn: "2026-09-30",
        type: "delay",
        title: "EU copies not yet at the fulfilment centre — no new date",
        details:
          "US and Canada shipping is complete (wave 2 and damage/parts replacements under " +
          "way). The EU/UK wave, planned to start fulfilling ~Sep 28, hasn't reached the " +
          "fulfilment centre after container pick-up, port and weather delays, and the " +
          "centre can't say when it will.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4813237",
      },
      {
        id: "hell-of-a-deal-e08",
        occurredOn: "2026-10-15",
        type: "campaign-update",
        title: "EU games reach the fulfilment centre; foil poker decks being reprinted",
        details:
          "The EU/UK games arrived at the fulfilment centre Oct 15, with packing set to start " +
          "within days. After backer reports of defects, the foil decks are being reprinted " +
          "(300gsm linen, cold-foil emboss, no edge foil) for ~mid-December; backers unhappy " +
          "with their decks can email for a replacement or an add-on refund.",
        sourceUrl:
          "https://www.kickstarter.com/projects/smirkanddagger/hell-of-a-deal/posts/4829647",
      },
      {
        id: "hell-of-a-deal-e09",
        occurredOn: "2026-10-19",
        type: "shipping-notice",
        title: "Order MF122479 shipped from Meeples (Dronten) — Maersk 8669301001",
        details:
          "Meeples Distributie shipped the order from its Dronten, Netherlands warehouse via " +
          "Maersk (tracking 8669301001). Listed contents: Hell of a Deal ×1 and Hell of a " +
          "Deal: Foil Poker Deck 2-Pack ×1.",
        sourceUrl: null,
      },
      {
        id: "hell-of-a-deal-e10",
        occurredOn: "2026-10-29",
        type: "status-change",
        title: "Delivered — handed over in Haar (DHL 00340433919540387698)",
        details:
          "The Maersk shipment went into DHL's network (announced Oct 26, Bremen GVZ Oct 27–28, " +
          "Aschheim Oct 29) and was delivered to the recipient in Haar on Oct 29 at 18:37.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "elements-of-truth",
    title: "Elements of Truth — Einsteinium Edition",
    shortTitle: "Elements of Truth",
    orderGroup: null,
    slug: "elements-of-truth",
    kind: "crowdfunding",
    status: "shipping",
    platform: "Kickstarter",
    campaignUrl:
      "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium",
    pledgeManagerUrl: null, // BackerKit survey; closed June 14 '26
    // Kickstarter's reward estimate at pledge time: Sep 2026. The Sep 25
    // shipping update started US/Australia/Asia only, holding EU-bound copies
    // (this pledge ships to Germany) for compliance approvals. The Nov 9
    // backer message puts the EU shipment at the Netherlands warehouse in
    // mid-December, some games arriving before Christmas, some in early
    // January: ETA December. The parcel got its Hermes label on Dec 17.
    originalEtaMonth: "2026-09",
    currentEtaMonth: "2026-12",
    pledgedOn: "2025-12-08",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 9900, // $99.00 Einsteinium Edition, collected
    shippingCents: 1500, // $15.00 worldwide shipping, collected with the pledge
    note:
      "Einsteinium Edition ($99.00, Kickstarter exclusive): the base game plus every " +
      "expansion pack — Community Designed booster, Veritasium, Astronomy, Engineering, " +
      "Physics and Technology question packs (800 questions total) — with neoprene mat, " +
      "6 chip stands and the premium wooden box. $15.00 worldwide shipping collected with " +
      "the pledge; any VAT collected later via BackerKit is not recorded. Campaign funded " +
      "Dec 13, 2025. All editions gained an X bluffing tile and thicker number tiles " +
      "during production. Shipping via Hermes (tracked, 4.41 kg): tracking " +
      "H1023311466747401081, label created Dec 17, 2026.",
    events: [
      {
        id: "elements-of-truth-e01",
        occurredOn: "2026-01-26",
        type: "campaign-update",
        title: "Production design finalizing — first deliveries aimed at August",
        details:
          "Designs and fact-checked questions being finalized, full production set for late " +
          "February, and the community deck's winning artwork revealed. Plan then: first " +
          "deliveries in August, ahead of the September pledge estimate.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4594832",
      },
      {
        id: "elements-of-truth-e02",
        occurredOn: "2026-05-18",
        type: "campaign-update",
        title: "X bluffing tile and thicker tiles added to all editions",
        details:
          "Production on track with freight from the manufacturer to fulfilment hubs aimed " +
          "at June. A new X tile enables a bluffing variant, and all editions upgraded to " +
          "thicker number tiles.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4694174",
      },
      {
        id: "elements-of-truth-e03",
        occurredOn: "2026-05-29",
        type: "campaign-update",
        title: "BackerKit survey out — address + VAT, deadline extended to June 14",
        details:
          "The survey collects final addresses and location-dependent VAT; extra base " +
          "copies could be added but no additional Veritasium/Einsteinium editions. The " +
          "June 7 deadline was extended to June 14 after Apple Private Relay addresses " +
          "blocked BackerKit's emails.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4702499",
      },
      {
        id: "elements-of-truth-e04",
        occurredOn: "2026-07-08",
        type: "campaign-update",
        title: "Final stages of production — timeline details promised soon",
        details:
          "Production photos shared with the game in its final stretch; concrete timeline " +
          "information promised for a later update, with the June freight plan no longer " +
          "mentioned.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4737811",
      },
      {
        id: "elements-of-truth-e05",
        occurredOn: "2026-08-31",
        type: "campaign-update",
        title: "Production complete — quality control underway",
        details:
          "The finished product passed into final quality control, the last stage before " +
          "games head to the distribution centers and shipping begins. Next update promised " +
          "when shipping is underway; no delivery month stated.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4784662",
      },
      {
        id: "elements-of-truth-e06",
        occurredOn: "2026-09-25",
        type: "delay",
        title: "Shipping starts in US, Australia & Asia — EU held for compliance approvals",
        details:
          "Shipments from the regional warehouses begin very soon for US, Australian and " +
          "Asian backers, with tracking sent on dispatch. Other regions, the EU included, " +
          "wait on country-specific compliance approvals outside the team's control; no " +
          "date given.",
        sourceUrl:
          "https://www.kickstarter.com/projects/elements-of-truth/elements-of-truth-by-veritasium/posts/4808584",
      },
      {
        id: "elements-of-truth-e07",
        occurredOn: "2026-11-09",
        type: "delay",
        title: "EU shipment reaches the Netherlands warehouse mid-December",
        details:
          "A backer message for EU backers: the shipment arrives at the Dutch distribution " +
          "centre in mid-December and GamesQuest dispatches once it is checked in, with " +
          "tracking from them. Some games may arrive before Christmas, others in early January.",
        sourceUrl: null,
      },
      {
        id: "elements-of-truth-e08",
        occurredOn: "2026-12-17",
        type: "status-change",
        title: "Shipping — Hermes tracking H1023311466747401081 created",
        details:
          "The parcel to Germany got a tracked Hermes label (4.41 kg) on Dec 17 at 19:21; " +
          "status Created, not yet in transit.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "parks-europe",
    title: "Parks Europe — Chalet Edition + Summit Edition",
    shortTitle: "Parks Europe",
    orderGroup: null,
    slug: "parks-europe",
    kind: "crowdfunding",
    status: "shipping",
    platform: "BackerKit",
    campaignUrl:
      "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion",
    pledgeManagerUrl: null, // BackerKit survey; closed Aug 31 '26, cards charged Sep 1
    // A BackerKit "Ready-to-Ship" campaign — printing ran during the campaign
    // and the page promises "Estimated to ship by October 2026". The Oct 13
    // update put the EU container at the fulfilment hub in late November; by
    // Nov 18 its Southampton arrival had slipped to Nov 30, with the hub
    // queue and the last leg still to come — so delivery reads as December.
    // Spiral Galaxy started dispatching mid-December; the parcel had tracking
    // and had cleared customs by Dec 17.
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2026-12",
    pledgedOn: "2026-08-03",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 17998, // $89.99 Chalet Edition + $89.99 Parks Summit Edition add-on, charged Aug 5
    shippingCents: null, // shipping + VAT charged Sep 1 via BackerKit; amount not recorded
    note:
      "Confirmation 1740949: Parks Europe Chalet Edition ($89.99, with the World Heritage " +
      "Sites mini expansion included free) plus the Parks Summit Edition add-on ($89.99). " +
      "Total $179.98 charged Aug 5, 2026; shipping + VAT charged separately Sep 1 via " +
      "BackerKit (amount not recorded), delivered DDP to the EU (Germany address). " +
      "Ready-to-Ship campaign: Panda printed during the campaign and community-reported " +
      "typo errata were folded into the shipped copies. EU boxes carry two extra " +
      "green-directive compliance stickers (same contents, same window). Shipped from " +
      "Spiral Galaxy in mid-December; tracking DG30748076444 (to Haar, DE).",
    events: [
      {
        id: "parks-europe-e01",
        occurredOn: "2026-08-03",
        type: "campaign-update",
        title: "Gen Con preview — errata folded into the print run",
        details:
          "Preview copies shown at Gen Con while the campaign ran; community-spotted typos " +
          "and errata were sent to Panda for correction in every shipped copy. The box lid " +
          "interior hides a map of all 48 featured Parks. (Date approximate.)",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/48416",
      },
      {
        id: "parks-europe-e02",
        occurredOn: "2026-08-06",
        type: "status-change",
        title: "Campaign funded — $582,182 from 5,249 backers, games already printing",
        details:
          "As a Ready-to-Ship campaign the files were done and printing underway before the " +
          "campaign closed. An aggressive pledge-manager/freight/fulfilment timeline targets " +
          "the promised October delivery; ~800 extra copies were offered to backers when the " +
          "pledge manager opened. (Date approximate.)",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/49299",
      },
      {
        id: "parks-europe-e03",
        occurredOn: "2026-08-29",
        type: "campaign-update",
        title: "Pledge manager closed Aug 31 — cards charged Sep 1, containers load soon",
        details:
          "Shipping, taxes and add-ons were charged Tuesday Sep 1 (US time); that day's " +
          "BackerKit data routes games from the manufacturer to each region's fulfilment " +
          "hub, with assembly next and containers loading in the coming weeks. EU-bound " +
          "boxes gain two compliance stickers for the EU green-transition directive — same " +
          "ship window. (Date approximate.)",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/50907",
      },
      {
        id: "parks-europe-e04",
        occurredOn: "2026-10-13",
        type: "status-change",
        title: "Production finished Sep 24 — EU container waiting at the port",
        details:
          "Parks Europe finished production September 24. The US shipment is on the water; " +
          "the Canada, Europe and Australia containers are packed and waiting at the port in " +
          "China for their ships.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/53168",
      },
      {
        id: "parks-europe-e05",
        occurredOn: "2026-10-13",
        type: "delay",
        title: "Typhoons and Golden Week miss every sailing — EU hub arrival late November",
        details:
          "No container left China on schedule: a typhoon slowed the wooden-parts factory, " +
          "four typhoons and daily intake limits backed up Yantian port, and Golden Week " +
          "(Oct 1–7) followed. Expected hub arrivals: Australia late October, US early " +
          "November, Canada/UK/EU late November — hub dates, not doorstep dates; backers are " +
          "promised their copies before retail.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/53168",
      },
      {
        id: "parks-europe-e06",
        occurredOn: "2026-11-02",
        type: "campaign-update",
        title: "UK/EU games on the water — fulfilment centres late Nov to early Dec",
        details:
          "US games reached the US fulfilment centre that week (addresses locked); AUS/NZ " +
          "expected the week of Nov 9, Canada late Nov–early Dec. UK/Europe containers are " +
          "on the water, due at the fulfilment centres late November to early December. " +
          "Missing or damaged pieces go through Keymaster's form or hello@keymaster.fun; " +
          "a Watch It Played how-to-play video is in the works.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/55720",
      },
      {
        id: "parks-europe-e07",
        occurredOn: "2026-11-11",
        type: "shipping-notice",
        title: "US tracking numbers sent — US orders shipping via Fulfillrite",
        details:
          "Community post: the new US fulfilment partner Fulfillrite had not sent tracking " +
          "automatically, so Keymaster pushed the numbers out by hand; about 300 more US " +
          "orders were to ship the next day. Nothing for Europe yet.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/discussions/114825",
      },
      {
        id: "parks-europe-e08",
        occurredOn: "2026-11-18",
        type: "delay",
        title: "EU ship anchored off Senegal — Southampton arrival slips from Nov 23 to Nov 30",
        details:
          "Community post: 2,659 of 5,265 orders fulfilled (50.5%) and the US done. The " +
          "UK/EU container's vessel is anchored off the coast of Senegal and its estimated " +
          "arrival into Southampton moved from November 23 to November 30, before the hub " +
          "and the last leg to the door.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/discussions/115875",
      },
      {
        id: "parks-europe-e09",
        occurredOn: "2026-11-18",
        type: "note",
        title: "Standard edition already in UK/EU shops — refund offered to backers who buy retail",
        details:
          "Community post: distributors' standard-edition stock left the factory with the " +
          "backer container but wasn't delayed, and some UK/EU retailers ignored the street " +
          "date. The Chalet Edition is backer-only; a backer who would rather buy the " +
          "standard edition in a shop can email hello@keymaster.fun for a refund.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/discussions/115870",
      },
      {
        id: "parks-europe-e10",
        occurredOn: "2026-12-01",
        type: "shipping-notice",
        title: "EU container at UK port — Spiral Galaxy dispatch in 1–2 weeks; refunds offered",
        details:
          "The UK/EU games reached port and were booked for delivery to Spiral Galaxy on " +
          "December 4, with dispatch hoped for the following week or the one after. Keymaster " +
          'apologised for the two-month slip and vague "soon" dates and offered a no-questions ' +
          "refund via hello@keymaster.fun. The Watch It Played how-to-play video is live.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/58262",
      },
      {
        id: "parks-europe-e11",
        occurredOn: "2026-12-15",
        type: "shipping-notice",
        title: "Spiral Galaxy ~50% through UK/EU orders — rest by end of week",
        details:
          "Spiral Galaxy had shipped about half of the UK/EU orders within seven days of " +
          "receiving them and expected to finish by the end of the week, so some games will " +
          "miss Christmas. Replacement parts are in hand; requests go through the parts form.",
        sourceUrl:
          "https://www.backerkit.com/c/projects/keymaster/parks-europe-chalet-edition-free-expansion/updates/59449",
      },
      {
        id: "parks-europe-e12",
        occurredOn: "2026-12-17",
        type: "shipping-notice",
        title: "Tracking DG30748076444 — parcel cleared customs",
        details:
          "The parcel to Haar, DE was processed and handed to the delivery partner and showed " +
          '"Customs Cleared" at 11:35 on December 17; not yet received by the delivery partner.',
        sourceUrl: null,
      },
    ],
  },
  // One BackerKit pledge (Gloomhaven Grand Festival, confirmation 182879,
  // $905 charged up front on 2023-07-20), split into its four shipping waves
  // so each carries an honest pipeline status. Per-wave shipping + taxes are
  // charged separately when each wave freights; none of those amounts are
  // recorded. Update dates are refined from post wording (the BackerKit feed
  // only shows relative timestamps).
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "gloomhaven-festival-frosthaven",
    title: "Gloomhaven Grand Festival — Frosthaven Wave (1–2)",
    shortTitle: "Frosthaven",
    orderGroup: { id: "gloomhaven-festival", title: "Gloomhaven Grand Festival" },
    slug: "frosthaven",
    kind: "crowdfunding",
    status: "delivered",
    platform: "BackerKit",
    campaignUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven",
    pledgeManagerUrl: null, // BackerKit pledge manager; waves 1–2 closed Sep 22 '23
    // Campaign-time communications had wave-1 production starting end of
    // July '23 (≈ delivery around end of 2023); by Sep '23 the stated plan
    // was freight in early November with no Christmas guarantee. The EU wave
    // actually landed spring 2024.
    originalEtaMonth: "2023-12",
    currentEtaMonth: "2024-05",
    pledgedOn: "2023-07-20",
    deliveredOn: "2024-05-31", // approximate — EU add-on orders finished May–early June '24
    currency: "USD",
    pledgeCents: 27000, // Frosthaven 2nd printing $180 + Play Surface Books $50 + FH Solo Scenarios $10 + Forteller $15 + Buttons & Bugs $15
    shippingCents: null, // wave 1–2 shipping + taxes charged Sep 22 '23; amount not recorded
    note:
      "Waves 1–2 of pledge 182879: Frosthaven (Second Printing, $180), Frosthaven Play " +
      "Surface Book Set ($50), Frosthaven Solo Scenarios ($10), Frosthaven Forteller audio " +
      "narration ($15 — digital code, sent ahead in late Jan 2024) and Gloomhaven: Buttons & " +
      "Bugs ($15). EU fulfilment ran Mar–Jun 2024 after Suez-rerouting freight delays, a DHL " +
      "packaging issue for Buttons & Bugs, and a warehouse illness shutdown.",
    events: [
      {
        id: "gloomhaven-festival-frosthaven-e01",
        occurredOn: "2023-09-20",
        type: "campaign-update",
        title: "Pledge manager live — waves 1–2 charged September 22",
        details:
          "Fulfilment plan set as five waves (Frosthaven, Buttons & Bugs, Gloomhaven 2E, " +
          "RPG, Miniatures), each charging shipping and taxes when it freights. Waves 1–2 " +
          "were already ~2 months behind: production entering end of September, freight " +
          "early November, nothing guaranteed by Christmas.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/2028",
      },
      {
        id: "gloomhaven-festival-frosthaven-e02",
        occurredOn: "2024-01-26",
        type: "campaign-update",
        title: "Waves 1–2 manufacturing complete — on the water",
        details:
          "All wave 1–2 product finished production and shipped; EU/UK/RoW arrivals were " +
          "expected before the end of March, slowed by freight rerouting away from the Suez " +
          "Canal. Forteller narration codes were sent out ahead of physical fulfilment.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/3290",
      },
      {
        id: "gloomhaven-festival-frosthaven-e03",
        occurredOn: "2024-03-08",
        type: "shipping-notice",
        title: "Frosthaven arrives in the EU — add-ons container trailing",
        details:
          "The Frosthaven containers reached the EU fulfilment partner and plain-Frosthaven " +
          "orders began shipping; the container with Play Surface Books, Buttons & Bugs and " +
          "other add-ons arrived ~2 weeks later, so orders containing add-ons waited.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/4065",
      },
      {
        id: "gloomhaven-festival-frosthaven-e04",
        occurredOn: "2024-06-04",
        type: "status-change",
        title: "EU fulfilment wraps — delivered",
        details:
          "After a DHL parcel-size issue forced new Buttons & Bugs mailers and a warehouse " +
          "illness shut the EU facility for weeks, the last ~1,000 EU orders shipped in " +
          "early June. US, Canada, UK and AU/NZ had completed earlier in the spring.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/7319",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "gloomhaven-festival-gloomhaven",
    title: "Gloomhaven Grand Festival — Gloomhaven 2E Wave (3)",
    shortTitle: "Gloomhaven 2E",
    orderGroup: { id: "gloomhaven-festival", title: "Gloomhaven Grand Festival" },
    slug: "gloomhaven",
    kind: "crowdfunding",
    status: "delivered",
    platform: "BackerKit",
    campaignUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven",
    pledgeManagerUrl: null, // BackerKit pledge manager; wave 3 closed Jun 7 '24
    // The campaign's original Gloomhaven 2E estimate was ~March 2024 (the
    // June '24 update admits being "almost a year behind" it). EU fulfilment
    // actually ran Aug–Sep 2025 after a production-defect freight cancel.
    originalEtaMonth: "2024-03",
    currentEtaMonth: "2025-09",
    pledgedOn: "2023-07-20",
    deliveredOn: "2025-09-15", // approximate — EU wave-3 fulfilment ran through Aug–Sep '25
    currency: "USD",
    pledgeCents: 22000, // GH2E Class Upgrade Pack $75 + GH2E Solo Scenarios $10 + Frosthaven LaserOx Organizer (Monster Box) $135
    shippingCents: null, // wave 3 shipping + taxes charged Jun 7 '24; amount not recorded
    note:
      "Wave 3 of pledge 182879: Gloomhaven (2nd Edition) Class Upgrade Pack ($75) and Solo " +
      "Scenarios ($10), plus the Frosthaven LaserOx Organizer Monster Box ($135) — LaserOx " +
      "organizers for all regions shipped directly from LaserOx in the wave-3 window " +
      "(Aug 2025). No Gloomhaven 2E base game in this pledge. The wave ran ~18 months late: " +
      "the first full production run was rejected for warped boards and badly assembled " +
      "miniatures, cancelling booked ocean freight in Jan 2025.",
    events: [
      {
        id: "gloomhaven-festival-gloomhaven-e01",
        occurredOn: "2024-06-04",
        type: "campaign-update",
        title: "Wave 3 pledge manager closes June 7 — revised timeline",
        details:
          "Cards charged at close. The revised plan — production complete end of Nov '24, " +
          "freight by end of Jan '25, fulfilment complete end of Mar '25 — was already " +
          '"almost a year behind" the original ~March 2024 estimate, attributed to no ' +
          "project manager being assigned after playtesting.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/7319",
      },
      {
        id: "gloomhaven-festival-gloomhaven-e02",
        occurredOn: "2025-01-28",
        type: "delay",
        title: "Ocean freight cancelled over production defects",
        details:
          "Advance copies from the finished print run showed warped map boards, warped " +
          "scenario trackers, and poorly injected/assembled miniatures, so shipping was " +
          "halted and the product returned for rework — pushed further by the Lunar New " +
          "Year factory shutdown.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/16229",
      },
      {
        id: "gloomhaven-festival-gloomhaven-e03",
        occurredOn: "2025-05-06",
        type: "shipping-notice",
        title: "Reworked copies on the water for EU/UK/CA/AU",
        details:
          "Containers of reworked Gloomhaven loaded onto ships April 29 for the EU, UK, " +
          "Canada and AU/NZ, with Asia following; US copies were deliberately held last " +
          "while the tariff situation developed.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/22232",
      },
      {
        id: "gloomhaven-festival-gloomhaven-e04",
        occurredOn: "2025-08-06",
        type: "status-change",
        title: "EU fulfilment starts; LaserOx organizers ship direct — delivered",
        details:
          "EU/RoW orders started shipping in early August (after a missed logistics-queue " +
          "slot), wrapping through September; completed LaserOx organizers for all regions " +
          "shipped directly from LaserOx in the same window.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/26920",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "gloomhaven-festival-rpg",
    title: "Gloomhaven Grand Festival — RPG Deluxe Box (Wave 4)",
    shortTitle: "RPG Deluxe Box",
    orderGroup: { id: "gloomhaven-festival", title: "Gloomhaven Grand Festival" },
    slug: "gloomhaven",
    kind: "crowdfunding",
    status: "shipping",
    platform: "BackerKit",
    campaignUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven",
    pledgeManagerUrl: null, // final-wave BackerKit pledge manager reopened Jul 10 '26; closing expected Nov '26
    // No wave-4 promise survives in the accessible updates; the earliest
    // documented estimate (May '24) put RPG freight + fulfilment at Oct/Nov
    // 2024, used here as a conservative original. The June '26 conservative
    // timeline had RPG fulfilment Dec '26 – Jan '27; the Nov 3 '26 tracker
    // moved fulfilment to Jan–Feb '27 (same window as the minis); the
    // Dec 15 '26 update set the first RPG shipping wave for Jan 12–18 '27.
    originalEtaMonth: "2024-11",
    currentEtaMonth: "2027-01",
    pledgedOn: "2023-07-20",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 9000, // Gloomhaven RPG: Deluxe Box Set $90
    shippingCents: null, // wave 4–5 shipping + taxes are charged when the waves freight — still outstanding
    note:
      "Wave 4 of pledge 182879: Gloomhaven RPG Deluxe Box Set ($90), which now also gets a " +
      "free Gloomhaven Playing Cards deck ($12.99 value) added automatically at fulfilment. " +
      "Made in a different factory from the miniatures and ships separately. The RPG PDF " +
      "came by BackerKit email Nov 17. Cards not yet run were charged Nov 16 when the late " +
      "pledge manager closed (wave 4–5 shipping + taxes amount not recorded). As of Dec 15 " +
      "the EU container was still at sea (CMA CGM Jacques Saadé); first shipping wave " +
      "Jan 12–18 2027, address changes via support@cephalofair.com due Jan 6.",
    events: [
      {
        id: "gloomhaven-festival-rpg-e01",
        occurredOn: "2026-06-16",
        type: "campaign-update",
        title: "Conservative timeline set: RPG fulfilment Dec 2026 – Jan 2027",
        details:
          "With both remaining projects entering mass production, the factory-aligned " +
          "estimate has RPG ocean freight in September, arrival at fulfilment centers in " +
          "December, and fulfilment completing January 2027. Cephalofair committed to " +
          "twice-monthly updates and in-advance freight booking.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/45907",
      },
      {
        id: "gloomhaven-festival-rpg-e02",
        occurredOn: "2026-07-07",
        type: "campaign-update",
        title: "Final-wave pledge manager reopens July 10 — PPC approved",
        details:
          "The last pledge-manager window opened for ~a month (closure to be announced with " +
          "2 weeks' notice) for address updates and final add-ons. The RPG pre-production " +
          "copy arrived dialed-in, and every Deluxe Box order gained the free Gloomhaven " +
          "Playing Cards deck.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/47373",
      },
      {
        id: "gloomhaven-festival-rpg-e03",
        occurredOn: "2026-07-22",
        type: "campaign-update",
        title: "Mass production begins — all pre-production findings implemented",
        details:
          "Every pre-production sample finding was addressed, proofed and carried into mass " +
          "production, putting the RPG in the manufacturing phase; the Core Card Set sample " +
          "arrived. Focus shifts to the shipping plan while it is manufactured.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/48357",
      },
      {
        id: "gloomhaven-festival-rpg-e04",
        occurredOn: "2026-08-11",
        type: "campaign-update",
        title: "Mass production underway — Gen Con showcase",
        details:
          "RPG mass production proceeding without incident; the pre-production Deluxe Box " +
          "Set was shown at Gen Con 2026 to strong feedback.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/49733",
      },
      {
        id: "gloomhaven-festival-rpg-e05",
        occurredOn: "2026-08-26",
        type: "delay",
        title: "Master proofing copies slip a couple of weeks (~Sep 15)",
        details:
          "The Deluxe Box Set is taking the factory longer than anticipated, moving the " +
          "master-proofing-copy ready date to ~September 15; assembly begins after " +
          "approval, with an updated timeline promised in the next update.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/50655",
      },
      {
        id: "gloomhaven-festival-rpg-e06",
        occurredOn: "2026-09-15",
        type: "delay",
        title: "Production runs into October — ship loading mid/late October",
        details:
          "The official production sample was being built at the factory and production is " +
          "well underway; with drying and packing, the ship loads mid to late October. The " +
          "timeline chart moves production (was through September) and sea freight (was " +
          "Sep–Nov) to October–November; land freight Nov–Dec and fulfilment Dec–Jan are " +
          "unchanged.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/52120",
      },
      {
        id: "gloomhaven-festival-rpg-e07",
        occurredOn: "2026-09-29",
        type: "campaign-update",
        title: "Printed RPG drying before packing — PDF to follow after SPIEL",
        details:
          "The printed RPG components are drying before boxing and shrink-wrap, and a real " +
          "production-line copy arrived for review. The RPG PDF will reach backers via the " +
          "pledge manager after SPIEL, before the physical product; the miniatures may arrive " +
          "early enough to ship in the same wave. Timeline chart unchanged.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/53197",
      },
      {
        id: "gloomhaven-festival-rpg-e08",
        occurredOn: "2026-10-13",
        type: "campaign-update",
        title: "RPG in assembly — packing into containers starts Oct 15",
        details:
          "Assembly is underway (with some drying still going) and packing into cases and " +
          "containers was set to start that Thursday; each Deluxe set ships in its own thick, " +
          "foam-padded carton. The PDF is expected early November, the pledge manager should " +
          "close in November, and the timeline chart is unchanged.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/54265",
      },
      {
        id: "gloomhaven-festival-rpg-e09",
        occurredOn: "2026-11-03",
        type: "delay",
        title: "Ocean freight booked — tracker moves RPG fulfilment to Jan–Feb 2027",
        details:
          "The RPG is loading into containers and ocean freight is officially booked, with " +
          "pick-up for the port within the week. The tracker chart now has production in " +
          "November, sea freight Nov–Dec, land freight Dec–Jan and fulfilment Jan–Feb (was " +
          "Dec–Jan). Shown at SPIEL from a factory Deluxe set; every RPG backer gets the PDF free.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/56084",
      },
      {
        id: "gloomhaven-festival-rpg-e10",
        occurredOn: "2026-11-03",
        type: "campaign-update",
        title: "Late pledge manager closes and unrun cards charged Nov 16, 12pm PST",
        details:
          "Two weeks' warning: the pledge manager shuts November 16 at 12pm PST, every card " +
          "not already run is charged then, and addresses can be changed in BackerKit until " +
          "then — afterwards only via support@cephalofair.com, with a last-chance address " +
          "freeze close to New Year.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/56084",
      },
      {
        id: "gloomhaven-festival-rpg-e11",
        occurredOn: "2026-11-17",
        type: "status-change",
        title: "RPG on the water — EU vessel still to be confirmed; PDFs emailed",
        details:
          "US, AU, CA and UK/RoW containers are at sea with vessel names and tracking links; " +
          "the EU vessel is still awaiting confirmation. Tracker: sea freight Nov–Dec, land " +
          "Dec–Jan, fulfilment Jan–Feb. BackerKit is emailing ~8,000 RPG PDF download links " +
          "(save the file — links expire when the campaign winds down).",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/57095",
      },
      {
        id: "gloomhaven-festival-rpg-e12",
        occurredOn: "2026-12-01",
        type: "shipping-notice",
        title: "All RPG containers at sea or on rails — EU on the CMA CGM Jacques Saadé",
        details:
          "Every region now has a named vessel: US, AU and UK/RoW at sea, the CA container " +
          "on a train to Ontario, and the EU copies aboard the CMA CGM Jacques Saadé. Errata " +
          "and free support PDFs went up at cephalofair.com/rpg; nothing ships to backers " +
          "before the new year.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/58265",
      },
      {
        id: "gloomhaven-festival-rpg-e13",
        occurredOn: "2026-12-15",
        type: "shipping-notice",
        title: "RPG fulfilment to start Jan 12–18 — EU ship queuing for Suez",
        details:
          "AU, CA and Asia copies are in their warehouses, UK/RoW is off the ship and the US " +
          "container is waiting in Atlanta; the EU vessel is queuing for the Suez Canal. " +
          "Shipping to backers starts after New Year, targeted Jan 12–18 2027, with all " +
          "regions starting around the same time.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/59453",
      },
      {
        id: "gloomhaven-festival-rpg-e14",
        occurredOn: "2026-12-15",
        type: "note",
        title: "RPG address changes due Jan 6; unpaid balances move to a second wave",
        details:
          "Address changes go to support@cephalofair.com by Jan 6. About 900 backers have " +
          "pending balances BackerKit won't charge and 56 have declined cards; anyone still " +
          "unpaid on Jan 8 ships in a second wave about a week after the first.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/59453",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "gloomhaven-festival-minis",
    title: "Gloomhaven Grand Festival — Miniatures Full Set (Wave 5)",
    shortTitle: "Miniatures",
    orderGroup: { id: "gloomhaven-festival", title: "Gloomhaven Grand Festival" },
    slug: "gloomhaven",
    kind: "crowdfunding",
    status: "production",
    platform: "BackerKit",
    campaignUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven",
    pledgeManagerUrl: null, // final-wave BackerKit pledge manager reopened Jul 10 '26; closing expected Nov '26
    // No wave-5 promise survives in the accessible updates; waves 4–5 were
    // originally sequenced to follow wave 3 (orig. March '24) within 2024, so
    // the wave-4 Oct/Nov '24 anchor is used as a conservative original here
    // too. The June '26 timeline had minis fulfilment completing Feb 2027;
    // the Dec 15 '26 update moved it to Feb/March 2027.
    originalEtaMonth: "2024-11",
    currentEtaMonth: "2027-03",
    pledgedOn: "2023-07-20",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 32500, // 🐉 Miniatures of Gloomhaven (Full) pledge level $325
    shippingCents: null, // wave 4–5 shipping + taxes are charged when the waves freight — still outstanding
    note:
      "Wave 5 of pledge 182879 — the pledge level itself: Miniatures of Gloomhaven (Full, " +
      "$325), every set in the line (Gloomhaven Core, Forgotten Circles, Jaws of the Lion, " +
      "Gloomhaven Summons, Frosthaven, Frosthaven Summons) with base rings and flight " +
      "stands; sets cover both Gloomhaven editions and suit the RPG. All sets ship " +
      "together, separately from the RPG (different factory). Wave 4–5 shipping + taxes " +
      "have NOT been charged yet — they hit when freight begins.",
    events: [
      {
        id: "gloomhaven-festival-minis-e01",
        occurredOn: "2026-06-16",
        type: "campaign-update",
        title: "Conservative timeline set: minis fulfilment Jan–Feb 2027",
        details:
          "The factory-aligned estimate: molds complete in June, mass production through " +
          "the summer, assembly September, ocean freight October, fulfilment beginning " +
          "January and completing February 2027 — deliberately padded for the Nov/Dec " +
          "logistics dead zone.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/45907",
      },
      {
        id: "gloomhaven-festival-minis-e02",
        occurredOn: "2026-07-07",
        type: "campaign-update",
        title: "First mass-production samples reviewed",
        details:
          "White-box Core Set sample and first mass-production miniatures arrived: models " +
          "solid with correct quantities and universal base-ring fit, but a few flying " +
          "models needed mold adjustments, and embossed base-ring numbering was dropped " +
          "for paint-only legibility.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/47373",
      },
      {
        id: "gloomhaven-festival-minis-e03",
        occurredOn: "2026-07-22",
        type: "delay",
        title: "Heat wave pauses some production ~2 weeks",
        details:
          "An intense heat wave at the factory caused warping and detail loss in injection " +
          "molding, caught by quality control; some production paused, delaying SOME work by " +
          "about two weeks. Core Set trays arrived and final box dimensions were locked for " +
          "packaging.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/48357",
      },
      {
        id: "gloomhaven-festival-minis-e04",
        occurredOn: "2026-08-11",
        type: "delay",
        title: "Mass production paused ~2 weeks for flight-stand mold fixes",
        details:
          "The factory's engineers found inconsistent flight-stand fit across flying " +
          "models even after earlier modifications, so production paused while every " +
          "affected mold was corrected; new samples came back much improved.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/49733",
      },
      {
        id: "gloomhaven-festival-minis-e05",
        occurredOn: "2026-08-26",
        type: "campaign-update",
        title: "Production ramping back up — packaging files submitted",
        details:
          "The flight-stand and base-ring inconsistencies are solved and the factory was " +
          "asked to ramp up to recover the lost time; all packaging and tray map files " +
          "were being submitted for full-art samples.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/50655",
      },
      {
        id: "gloomhaven-festival-minis-e06",
        occurredOn: "2026-09-15",
        type: "campaign-update",
        title: "On track — production underway, fulfilment still Jan–Feb 2027",
        details:
          "With the flight-stand issues resolved, the miniatures themselves are in production " +
          "and tray-map and packaging samples are due for approval. The timeline chart keeps " +
          "production through October, sea freight Oct–Dec, land freight Dec–Jan and " +
          "fulfilment Jan–Feb.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/52120",
      },
      {
        id: "gloomhaven-festival-minis-e07",
        occurredOn: "2026-09-29",
        type: "campaign-update",
        title: "Minis may arrive early enough to ship with the RPG",
        details:
          "Factory photos show bins of finished miniatures waiting to be trayed and packaged. " +
          "The minis may arrive a little earlier than expected, letting them ship in the same " +
          "wave as the RPG — depending on ships and routes.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/53197",
      },
      {
        id: "gloomhaven-festival-minis-e08",
        occurredOn: "2026-10-13",
        type: "campaign-update",
        title: "All minis made — hand-trayed, onto ships in the next few weeks",
        details:
          "Every set in the line is in production; minis, trays and boxes were sent to a " +
          "central site where ~1.5 million miniatures are being placed into trays by hand, " +
          "with ship loading expected in the next few weeks. Timeline chart unchanged " +
          "(sea freight Oct–Dec, fulfilment Jan–Feb).",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/54265",
      },
      {
        id: "gloomhaven-festival-minis-e09",
        occurredOn: "2026-11-03",
        type: "campaign-update",
        title: "Minis in assembly — packaging in, may ship alongside the RPG",
        details:
          "Miniatures are officially in assembly and the packaging arrived before SPIEL. They " +
          "come from a different factory on a different ship from the RPG but should arrive " +
          "close to it, so Cephalofair hopes to combine shipments. Tracker: production " +
          "November, sea freight Nov–Dec, land Dec–Jan, fulfilment Jan–Feb.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/56084",
      },
      {
        id: "gloomhaven-festival-minis-e10",
        occurredOn: "2026-11-17",
        type: "campaign-update",
        title: "Production done — minis containers loading",
        details:
          "The tracker ticks production off and marks the minis as container loading, with " +
          "sea freight Nov–Dec, land Dec–Jan and fulfilment Jan–Feb. Size photos next to " +
          "HeroQuest, D&D, Warhammer and Marvel figures on a 1-inch grid show typical mini size " +
          "(made to fit the map tiles and the existing mercenary minis).",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/57095",
      },
      {
        id: "gloomhaven-festival-minis-e11",
        occurredOn: "2026-12-01",
        type: "campaign-update",
        title: "All minis assembled and packed — loading into containers",
        details:
          "Every miniature set is assembled and packaged; cartons are going into containers, " +
          "with ship tracking expected next update. Most orders are pre-bundled at the factory " +
          "and cartons are foam-padded. Painting-guide videos with Jamie Daggers are coming, " +
          "and the Army Painter kits were upgraded to full acrylic.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/58265",
      },
      {
        id: "gloomhaven-festival-minis-e12",
        occurredOn: "2026-12-15",
        type: "delay",
        title: "Cartoning ran long — minis fulfilment now Feb/March 2027",
        details:
          "Cartoning and palletizing over 6 million minis (pre-packed per order) took longer " +
          "than estimated, and the tracker still shows containers being packed. Container " +
          "pickup starts the week after; minis fulfilment is now Feb/March 2027, oceans " +
          "willing.",
        sourceUrl: "https://www.backerkit.com/c/projects/cephalofair/gloomhaven/updates/59453",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "publish-or-perish",
    title:
      "Publish or Perish — All-in Bundle: base game + all 3 expansion packs + 3 Enchanted Charms",
    shortTitle: "Publish or Perish",
    orderGroup: null,
    slug: "publish-or-perish",
    kind: "retail",
    status: "delivered",
    platform: "Publisher webshop",
    campaignUrl: "https://publishorperish.games/",
    pledgeManagerUrl: null, // webshop order page link not recorded
    originalEtaMonth: null, // in-stock shop order — no stated ETA
    currentEtaMonth: null,
    pledgedOn: "2026-08-03",
    deliveredOn: "2026-08-06",
    currency: "EUR",
    pledgeCents: 7046, // €70.46 All-in Bundle, paid with the order
    shippingCents: 572, // €5.72 "Standard Academic Pace" shipping
    note:
      "Order #6486 at the publisher's webshop (publishorperish.games): All-in Bundle — The " +
      "Publish or Perish Game + all 3 expansion packs + 3 Enchanted Charms. €70.46 + €5.72 " +
      'shipping ("Standard Academic Pace"), no tax — €76.18 total.',
    events: [
      {
        id: "publish-or-perish-e01",
        occurredOn: "2026-08-03",
        type: "note",
        title: "Order placed at the publisher's webshop",
        details:
          "Order #6486: All-in Bundle (base game + all 3 expansion packs + 3 Enchanted " +
          'Charms), €70.46 + €5.72 "Standard Academic Pace" shipping — €76.18 total. The ' +
          "confirmation says the order is being prepared for dispatch.",
        sourceUrl: null,
      },
      {
        id: "publish-or-perish-e02",
        occurredOn: "2026-08-06",
        type: "status-change",
        title: "Delivered",
        details: "Arrived three days after the order.",
        sourceUrl: null,
      },
    ],
  },
  // One KOSMOS webshop order (#287225, Aug 11 '26) containing two Medical
  // Mysteries cases shipped together — split per game so each carries its own
  // catalog slug; the UI folds them into a single card.
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "medical-mysteries-miami",
    title: "Medical Mysteries — Miami Flatline",
    shortTitle: "Miami Flatline",
    orderGroup: { id: "medical-mysteries", title: "Medical Mysteries" },
    slug: "medical-mysteries-miami",
    kind: "retail",
    status: "delivered",
    platform: "KOSMOS Shop",
    campaignUrl: "https://www.kosmos.de/de/medical-mysteries-miami-flatline-17641",
    pledgeManagerUrl: null, // webshop order page link not recorded
    originalEtaMonth: null, // in-stock shop order — no stated ETA
    currentEtaMonth: null,
    pledgedOn: "2026-08-11",
    deliveredOn: "2026-08-14", // approximate — standard shipping within Germany, exact day not recorded
    currency: "EUR",
    pledgeCents: 2499, // €24.99, paid with the order
    shippingCents: 0, // free standard shipping on the order
    note:
      "Order #287225 at the KOSMOS webshop, together with New York Emergency Room: €24.99 " +
      "each, €49.98 total (incl. €7.98 VAT), free standard shipping. Arrived within the " +
      "week (exact date approximate).",
    events: [
      {
        id: "medical-mysteries-miami-e01",
        occurredOn: "2026-08-11",
        type: "note",
        title: "Order placed at the KOSMOS webshop",
        details:
          "Order #287225: Miami Flatline + New York Emergency Room, €24.99 each — €49.98 " +
          "total (incl. €7.98 VAT), free standard shipping. The confirmation says the order " +
          "is being prepared for dispatch.",
        sourceUrl: null,
      },
      {
        id: "medical-mysteries-miami-e02",
        occurredOn: "2026-08-14",
        type: "status-change",
        title: "Delivered",
        details: "Arrived a few days after the order (exact date approximate).",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "medical-mysteries-nyc",
    title: "Medical Mysteries — New York Emergency Room",
    shortTitle: "New York Emergency Room",
    orderGroup: { id: "medical-mysteries", title: "Medical Mysteries" },
    slug: "medical-mysteries-nyc",
    kind: "retail",
    status: "delivered",
    platform: "KOSMOS Shop",
    campaignUrl: "https://www.kosmos.de/de/medical-mysteries-new-york-emergency-room-17640",
    pledgeManagerUrl: null, // webshop order page link not recorded
    originalEtaMonth: null, // in-stock shop order — no stated ETA
    currentEtaMonth: null,
    pledgedOn: "2026-08-11",
    deliveredOn: "2026-08-14", // approximate — standard shipping within Germany, exact day not recorded
    currency: "EUR",
    pledgeCents: 2499, // €24.99, paid with the order
    shippingCents: 0, // free standard shipping on the order
    note:
      "Order #287225 at the KOSMOS webshop, together with Miami Flatline: €24.99 each, " +
      "€49.98 total (incl. €7.98 VAT), free standard shipping. Arrived within the week " +
      "(exact date approximate).",
    events: [
      {
        id: "medical-mysteries-nyc-e01",
        occurredOn: "2026-08-11",
        type: "note",
        title: "Order placed at the KOSMOS webshop",
        details:
          "Order #287225: New York Emergency Room + Miami Flatline, €24.99 each — €49.98 " +
          "total (incl. €7.98 VAT), free standard shipping. The confirmation says the order " +
          "is being prepared for dispatch.",
        sourceUrl: null,
      },
      {
        id: "medical-mysteries-nyc-e02",
        occurredOn: "2026-08-14",
        type: "status-change",
        title: "Delivered",
        details: "Arrived a few days after the order (exact date approximate).",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "bomb-busters",
    title: "Pegasus Spiele Bomb Busters (Multi-Colour)",
    shortTitle: "Bomb Busters",
    orderGroup: null,
    slug: "bomb-busters",
    kind: "retail",
    status: "delivered",
    platform: "Amazon.de",
    campaignUrl: null, // marketplace listing link not recorded
    pledgeManagerUrl: null, // order page link not recorded
    originalEtaMonth: null, // in-stock marketplace order — no stated ETA
    currentEtaMonth: null,
    pledgedOn: "2026-09-06",
    deliveredOn: "2026-09-09",
    currency: "EUR",
    pledgeCents: 3044, // €30.44, paid with the order
    shippingCents: 0, // free postage & packing
    note:
      "Amazon.de order 305-4023752-0938758, sold by Handelskontor Dinkels: €30.44 with free " +
      "postage & packing. Return or replacement eligible until 25 September 2026.",
    events: [
      {
        id: "bomb-busters-e01",
        occurredOn: "2026-09-06",
        type: "note",
        title: "Order placed on Amazon.de",
        details:
          "Order 305-4023752-0938758, sold by Handelskontor Dinkels: €30.44 item subtotal, " +
          "€0.00 postage & packing, €30.44 total.",
        sourceUrl: null,
      },
      {
        id: "bomb-busters-e02",
        occurredOn: "2026-09-09",
        type: "status-change",
        title: "Delivered",
        details:
          "Delivered on 9 September. Return, replacement or withdrawal eligible until " +
          "25 September 2026.",
        sourceUrl: null,
      },
    ],
  },
  // One Thunderworks pledge-manager order (#KHRL825NA, Oct 11 '26): the
  // Stonespine Architects: Invasion late pledge plus four add-ons, billed
  // together in USD and shipped in two waves of four items from Germany. One
  // card per game, as with every other purchase — only the two FlipToons
  // seasons share a card (both link the FlipToons catalog entry). Which items
  // ride which wave is inferred: the confirmation only says "4 items now,
  // 4 items March 2027", and the Invasion bundle (new expansion + its
  // reprints) is the part still to be manufactured. Wave-1 shipping ($8.00)
  // is split evenly over its four items.
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "stonespine-architects-invasion",
    title:
      "Stonespine Architects — Invasion All-In: Invasion CE, Marauder Pack, Shrines & " +
      "Fountains, base game (2nd printings)",
    shortTitle: "Stonespine Architects: Invasion",
    orderGroup: null,
    slug: "stonespine-architects",
    kind: "crowdfunding",
    status: "production",
    platform: "Kickstarter",
    campaignUrl:
      "https://www.kickstarter.com/projects/thunderworks/stonespine-architects-invasion-expansion",
    pledgeManagerUrl: null, // Thunderworks pledge-manager order page link not recorded
    // The confirmation's estimate for the second shipment.
    originalEtaMonth: "2027-03",
    currentEtaMonth: "2027-03",
    pledgedOn: "2026-10-11",
    deliveredOn: null,
    currency: "USD",
    pledgeCents: 12852, // $108.00 (after the $35.95 reward discount) + $20.52 VAT (19%), paid
    shippingCents: 1500, // $15.00 for shipment 2 of 2
    note:
      "Thunderworks order #KHRL825NA (Stonespine Architects Invasion Pledge Manager), " +
      "Invasion Expansion (All-In) from the EU: Invasion Collector's Edition, Marauder Pack " +
      "mini-expansion, Shrines & Fountains mini-expansion (2nd printing, 7 dungeon cards) and " +
      "Stonespine Architects base game (2nd printing). $143.95 less a $35.95 reward discount = " +
      "$108.00 + 19% German VAT, VAT pre-paid; ships from Germany in shipment 2 of 2 " +
      "(est. March 2027, $15.00). Whole order: $360.33 + $23.00 shipping = $383.33.",
    events: [
      {
        id: "stonespine-architects-invasion-e01",
        occurredOn: "2026-10-11",
        type: "note",
        title: "Late pledge placed in the Thunderworks pledge manager",
        details:
          "Order #KHRL825NA: Invasion Expansion (All-In) at $108.00 after a $35.95 reward " +
          "discount, plus FlipToons, FlipToons: Season 2, Questline and the Tenpenny Parks " +
          "Collector's Edition — $383.33 total incl. 19% VAT and $23.00 shipping. Two " +
          "shipments from Germany: four items in 5–8 business days, four in March 2027.",
        sourceUrl: null,
      },
      {
        id: "stonespine-architects-invasion-e02",
        occurredOn: "2026-10-27",
        type: "campaign-update",
        title: "Samples approved — mass production begins",
        details:
          "All molds are done and the preproduction copies of every SKU are approved, after " +
          "fixes to the base game and Collector's Edition inserts. The final manufactured " +
          "copies are due for approval by the end of November. Schedule unchanged: " +
          "fulfilment hubs Jan–Feb, backers March 2027. Rewards can be added until Dec 1.",
        sourceUrl:
          "https://www.kickstarter.com/projects/thunderworks/stonespine-architects-invasion-expansion/posts/4841186",
      },
      {
        id: "stonespine-architects-invasion-e03",
        occurredOn: "2026-11-23",
        type: "campaign-update",
        title: "Mass production nearly done — freight planning next",
        details:
          "The factory expects to finish mass production within a few weeks; assembly follows " +
          "in December, shipping to fulfilment hubs Jan–Feb and delivery to backers in March " +
          "2027, unchanged. Retail moved from April to May 2027 so backers get theirs first. " +
          "Add-ons close Dec 1; address changes are open until Feb 1, 2027.",
        sourceUrl:
          "https://www.kickstarter.com/projects/thunderworks/stonespine-architects-invasion-expansion/posts/4868472",
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "fliptoons",
    title: "FlipToons",
    shortTitle: "FlipToons",
    orderGroup: { id: "fliptoons", title: "FlipToons" },
    slug: "fliptoons",
    kind: "retail",
    status: "delivered",
    platform: "Thunderworks Games",
    campaignUrl: null,
    pledgeManagerUrl: null, // order page link not recorded
    // Shipment 1: "5–8 business days" from Oct 11; arrived Oct 15.
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2026-10",
    pledgedOn: "2026-10-11",
    deliveredOn: "2026-10-15",
    currency: "USD",
    pledgeCents: 2374, // $19.95 + $3.79 VAT (19%), paid
    shippingCents: 200, // a quarter of shipment 1's $8.00
    note:
      "Add-on in Thunderworks order #KHRL825NA (with the Stonespine Architects: Invasion " +
      "pledge): $19.95 + 19% German VAT, VAT pre-paid. Ships from Germany in shipment 1 of 2 " +
      "(5–8 business days, $8.00 for its four items).",
    events: [
      {
        id: "fliptoons-e01",
        occurredOn: "2026-10-11",
        type: "note",
        title: "Ordered as an add-on in the Thunderworks pledge manager",
        details:
          "Order #KHRL825NA: $19.95 + VAT, in shipment 1 of 2 from Germany (5–8 business days).",
        sourceUrl: null,
      },
      {
        id: "fliptoons-e02",
        occurredOn: "2026-10-13",
        type: "shipping-notice",
        title: "Shipment 1 handed to DHL — tracking 018096206518",
        details:
          "Sent by Happyshops GmbH within Germany with DHL (tracking 018096206518), together " +
          "with the order's other shipment-1 items.",
        sourceUrl: null,
      },
      {
        id: "fliptoons-e03",
        occurredOn: "2026-10-15",
        type: "status-change",
        title: "Delivered",
        details:
          "DHL delivered shipment 1 to the letterbox on Oct 15 at 14:30, four days after the order.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "fliptoons-season-2",
    title: "FlipToons: Season 2",
    shortTitle: "FlipToons: Season 2",
    orderGroup: { id: "fliptoons", title: "FlipToons" },
    slug: "fliptoons",
    kind: "retail",
    status: "delivered",
    platform: "Thunderworks Games",
    campaignUrl: null,
    pledgeManagerUrl: null, // order page link not recorded
    // Shipment 1: "5–8 business days" from Oct 11; arrived Oct 15.
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2026-10",
    pledgedOn: "2026-10-11",
    deliveredOn: "2026-10-15",
    currency: "USD",
    pledgeCents: 2374, // $19.95 + $3.79 VAT (19%), paid
    shippingCents: 200, // a quarter of shipment 1's $8.00
    note:
      "Add-on in Thunderworks order #KHRL825NA (with the Stonespine Architects: Invasion " +
      "pledge): $19.95 + 19% German VAT, VAT pre-paid. Ships from Germany in shipment 1 of 2 " +
      "(5–8 business days, $8.00 for its four items).",
    events: [
      {
        id: "fliptoons-season-2-e01",
        occurredOn: "2026-10-11",
        type: "note",
        title: "Ordered as an add-on in the Thunderworks pledge manager",
        details:
          "Order #KHRL825NA: $19.95 + VAT, in shipment 1 of 2 from Germany (5–8 business days).",
        sourceUrl: null,
      },
      {
        id: "fliptoons-season-2-e02",
        occurredOn: "2026-10-13",
        type: "shipping-notice",
        title: "Shipment 1 handed to DHL — tracking 018096206518",
        details:
          "Sent by Happyshops GmbH within Germany with DHL (tracking 018096206518), together " +
          "with the order's other shipment-1 items.",
        sourceUrl: null,
      },
      {
        id: "fliptoons-season-2-e03",
        occurredOn: "2026-10-15",
        type: "status-change",
        title: "Delivered",
        details:
          "DHL delivered shipment 1 to the letterbox on Oct 15 at 14:30, four days after the order.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "questline",
    title: "Questline",
    shortTitle: "Questline",
    orderGroup: null,
    slug: "questline",
    kind: "retail",
    status: "delivered",
    platform: "Thunderworks Games",
    campaignUrl: null,
    pledgeManagerUrl: null, // order page link not recorded
    // Shipment 1: "5–8 business days" from Oct 11; arrived Oct 15.
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2026-10",
    pledgedOn: "2026-10-11",
    deliveredOn: "2026-10-15",
    currency: "USD",
    pledgeCents: 2374, // $19.95 + $3.79 VAT (19%), paid
    shippingCents: 200, // a quarter of shipment 1's $8.00
    note:
      "Add-on in Thunderworks order #KHRL825NA (with the Stonespine Architects: Invasion " +
      "pledge): $19.95 + 19% German VAT, VAT pre-paid. Ships from Germany in shipment 1 of 2 " +
      "(5–8 business days, $8.00 for its four items).",
    events: [
      {
        id: "questline-e01",
        occurredOn: "2026-10-11",
        type: "note",
        title: "Ordered as an add-on in the Thunderworks pledge manager",
        details:
          "Order #KHRL825NA: $19.95 + VAT, in shipment 1 of 2 from Germany (5–8 business days).",
        sourceUrl: null,
      },
      {
        id: "questline-e02",
        occurredOn: "2026-10-13",
        type: "shipping-notice",
        title: "Shipment 1 handed to DHL — tracking 018096206518",
        details:
          "Sent by Happyshops GmbH within Germany with DHL (tracking 018096206518), together " +
          "with the order's other shipment-1 items.",
        sourceUrl: null,
      },
      {
        id: "questline-e03",
        occurredOn: "2026-10-15",
        type: "status-change",
        title: "Delivered",
        details:
          "DHL delivered shipment 1 to the letterbox on Oct 15 at 14:30, four days after the order.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "tenpenny-parks-collectors-edition",
    title: "Tenpenny Parks: Collector's Edition",
    shortTitle: "Tenpenny Parks CE",
    orderGroup: null,
    slug: "tenpenny-parks",
    kind: "retail",
    status: "delivered",
    platform: "Thunderworks Games",
    campaignUrl: "https://www.thunderworksgames.com/tenpennyparks.html",
    pledgeManagerUrl: null, // order page link not recorded
    // Shipment 1: "5–8 business days" from Oct 11; arrived Oct 15.
    originalEtaMonth: "2026-10",
    currentEtaMonth: "2026-10",
    pledgedOn: "2026-10-11",
    deliveredOn: "2026-10-15",
    currency: "USD",
    pledgeCents: 16059, // $134.95 + $25.64 VAT (19%), paid
    shippingCents: 200, // a quarter of shipment 1's $8.00
    note:
      "Add-on in Thunderworks order #KHRL825NA (with the Stonespine Architects: Invasion " +
      "pledge): $134.95 + 19% German VAT, VAT pre-paid. Ships from Germany in shipment 1 of 2 " +
      "(5–8 business days, $8.00 for its four items).",
    events: [
      {
        id: "tenpenny-parks-collectors-edition-e01",
        occurredOn: "2026-10-11",
        type: "note",
        title: "Ordered as an add-on in the Thunderworks pledge manager",
        details:
          "Order #KHRL825NA: $134.95 + VAT, in shipment 1 of 2 from Germany (5–8 business days).",
        sourceUrl: null,
      },
      {
        id: "tenpenny-parks-collectors-edition-e02",
        occurredOn: "2026-10-13",
        type: "shipping-notice",
        title: "Shipment 1 handed to DHL — tracking 018096206518",
        details:
          "Sent by Happyshops GmbH within Germany with DHL (tracking 018096206518), together " +
          "with the order's other shipment-1 items.",
        sourceUrl: null,
      },
      {
        id: "tenpenny-parks-collectors-edition-e03",
        occurredOn: "2026-10-15",
        type: "status-change",
        title: "Delivered",
        details:
          "DHL delivered shipment 1 to the letterbox on Oct 15 at 14:30, four days after the order.",
        sourceUrl: null,
      },
    ],
  },
  {
    userId: "1RHEXQQBFFleqhj8CZ86aqgQKIUXv0At", // Mantas
    id: "on-call",
    title: "On Call — Full Workup Set: base game, New Wing expansion, Deluxe Components",
    shortTitle: "On Call",
    orderGroup: null,
    slug: "on-call",
    kind: "crowdfunding",
    status: "production",
    platform: "Kickstarter",
    campaignUrl:
      "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game",
    pledgeManagerUrl: null, // opens only close to fulfilment (Update #7, Oct 30 '26)
    // Kickstarter's reward estimate at pledge time. Updates #7–#8 give no
    // new delivery date: files go to the manufacturer for a test print.
    originalEtaMonth: "2027-08",
    currentEtaMonth: "2027-08",
    pledgedOn: null, // pledge day not recorded; collected when the campaign ended Oct 29 '26
    deliveredOn: null,
    currency: "SGD",
    pledgeCents: 12800, // S$128.00 Full Workup Set, collected
    shippingCents: null, // charged separately in the pledge manager
    note:
      "Full Workup Set (S$128.00, 25% off retail): On Call base game, New Wing expansion and " +
      "Deluxe Components, plus all applicable stretch goals. Pledge collected; shipping, " +
      "taxes and tariffs are charged separately in the pledge manager, which opens only close " +
      "to fulfilment because of volatile shipping prices, tariffs and taxes. Updates come " +
      "monthly at the end of each month.",
    events: [
      {
        id: "on-call-e01",
        occurredOn: "2026-10-29",
        type: "status-change",
        title: "Campaign funded — S$382,517 from 3,449 backers",
        details:
          "The 30-day campaign (Sep 29 – Oct 29 2026) ended successfully funded at S$382,517 " +
          "against a S$6,000 goal; the Full Workup Set pledge was collected.",
        sourceUrl:
          "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game",
      },
      {
        id: "on-call-e02",
        occurredOn: "2026-10-30",
        type: "campaign-update",
        title:
          "Final playtests of the campaign content — files to the manufacturer over the coming months",
        details:
          "Update #7: S$380K from 3,400 backers; pledges charged within about two weeks. Final " +
          "playtests of the content added during the campaign, then files finalised with the " +
          "manufacturer over the next couple of months. Backers voted the Troublemaker patients " +
          "in as the start-player mini-plushies; updates come monthly.",
        sourceUrl:
          "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game/posts/4844347",
      },
      {
        id: "on-call-e03",
        occurredOn: "2026-10-30",
        type: "note",
        title: "Pledge manager opens only close to fulfilment",
        details:
          "Because of volatile shipping prices, tariffs and taxes, the pledge manager — confirm " +
          "the pledge, add items, enter the address and pay shipping and taxes — opens only " +
          "close to the fulfilment date. Apple Hide-My-Email addresses may miss the invite.",
        sourceUrl:
          "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game/posts/4844347",
      },
      {
        id: "on-call-e04",
        occurredOn: "2026-11-30",
        type: "campaign-update",
        title: "Final playtests done — art files 98% ready for the manufacturer's test print",
        details:
          "Update #8: playtests of the new content and scenarios are complete and the art " +
          "files are 98% done for a manufacturer's test print. No delivery date given.",
        sourceUrl:
          "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game/posts/4873796",
      },
      {
        id: "on-call-e05",
        occurredOn: "2026-11-30",
        type: "note",
        title: "Nurse token colour poll — pink (Option 1) won with 72%",
        details:
          "Backers chose the Nurse token's colour: Option 1, pink, won 72% of 1,031 votes over " +
          "a beige alternative; the poll closed Dec 3 and the winner will be printed.",
        sourceUrl:
          "https://www.kickstarter.com/projects/kingandthepawn/on-call-command-your-er-in-an-intense-co-op-strategy-game/posts/4873796",
      },
    ],
  },
] satisfies readonly PurchaseRecord[];

export function purchasesForUser(userId: string): PurchaseRecord[] {
  return PURCHASES.filter((p) => p.userId === userId);
}
