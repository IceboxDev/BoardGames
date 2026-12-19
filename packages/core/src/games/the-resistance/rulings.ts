/**
 * Rulings on points the consolidated rulebook (v1.1) leaves open, and the one
 * place it contradicts itself. RULES.md cites each as *R:id*; `rulings.test.ts`
 * keeps the two in step. Each ruling names where the code applies it.
 */

import type { PlotCardId } from "./plot-cards";

export interface Ruling {
  /** What we play. */
  readonly ruling: string;
  /** Why — the rulebook's words it rests on, or what it leaves open. */
  readonly why: string;
  /** Where the code applies it. */
  readonly appliedIn: string;
}

/**
 * The 7-card deck for 5–6 players. The printed cards carry player-count marks
 * the rulebook doesn't list; this is one of every card that is held or used at
 * once except Opinion Maker (permanent, and twice as strong at a small table),
 * Establish Confidence (forces the leader every round it's drawn) and the
 * duplicate No Confidence / Keeping a Close Eye / Strong Leader copies.
 */
export const PLOT_DECK_5_6: readonly PlotCardId[] = [
  "overheard-conversation",
  "open-up",
  "no-confidence",
  "keeping-a-close-eye",
  "strong-leader",
  "in-the-spotlight",
  "take-responsibility",
];

export const RULINGS = {
  plotDeck56: {
    ruling: `5–6 players use one each of: ${PLOT_DECK_5_6.join(", ")}.`,
    why: "The rulebook says 7 cards, chosen by marks on the cards it doesn't list.",
    appliedIn: "plot-cards.ts:plotDeckFor",
  },
  plotWindows: {
    ruling:
      "An opportunity opens for every seat holding a card usable at that moment; seats decide in order from the leader clockwise, each once (play or pass). A card played in a window can open no new window for the seats already asked.",
    why: "'Each player gets one chance to play any applicable cards … may not pass and then subsequently elect to play cards later in the same opportunity.'",
    appliedIn: "plot.ts:openWindow",
  },
  takeResponsibility: {
    ruling:
      "Used as soon as it is received (it reads 'must'); with no other plot card held by anyone it is discarded unused. The taken card keeps its state (a held card stays held, Opinion Maker stays in force for its new holder).",
    why: "Printed with the hold icon, but its text is mandatory and names no trigger.",
    appliedIn: "plot.ts:receive",
  },
  looksShowLoyalty: {
    ruling:
      "Every look at a 'Character card' (Overheard Conversation, Establish Confidence, Open Up, Inquisitor) shows the current loyalty, never the character.",
    why: "Each module says to use the Inquisitor Loyalty cards instead of passing Character cards; in the base game the card is only its loyalty. One rule for every table.",
    appliedIn: "looks.ts:loyaltyOf",
  },
  strongLeader: {
    ruling:
      "Strong Leader is offered once at the start of each proposal, before the leader draws plot cards or proposes; the new leader then leads this proposal and the lead continues clockwise from them. It can't be played again until a vote has been taken.",
    why: "'Use of this card must be declared before the Leader takes any actions … another Strong Leader may not be played until a Vote has been taken.'",
    appliedIn: "plot.ts / game-engine.ts:beginProposal",
  },
  noConfidence: {
    ruling:
      "Offered right after a team is approved; using it turns the vote into a rejection (rejection count +1, the fifth = spies win) and the lead passes.",
    why: "'Using this card counts as failed Vote.'",
    appliedIn: "game-engine.ts:afterVote",
  },
  keepingACloseEye: {
    ruling:
      "After every card is played (and after the Sergeant), holders may each look at one played card of another team member; no card is looked at twice in a round. Trapper's set-aside card can't be looked at.",
    why: "'No more than one player may check a single player's Mission card on a round.'",
    appliedIn: "plot.ts:closeEyeTargets",
  },
  overheard: {
    ruling: "The receiver picks either neighbour.",
    why: "'One adjacent player.'",
    appliedIn: "plot.ts",
  },
  opinionMaker: {
    ruling:
      "Holders vote first and their votes are shown to everyone before the others vote; two holders vote together, neither seeing the other's.",
    why: "'Must select and reveal their Vote token before any other players have selected their Vote tokens.'",
    appliedIn: "game-engine.ts:voting",
  },
  assassination: {
    ruling:
      "After the third success the table talks (publicly — there is no private channel) and the Assassin names any player but themself; spies already known by the Commander's team are allowed targets but can't be the Commander.",
    why: "'The Spies discuss and the player with the Assassin character card will name one Resistance player.' Spy talk is public online, as everything is.",
    appliedIn: "game-engine.ts:assassinate",
  },
  combinations: {
    ruling:
      "Refused: Sergeant with Rogue, Reverser or Hunter at 7+ (special mission cards); Assassin with Hunter (two end-game hunts for one third success); a table whose special characters don't fit its 3/2…6/4 split; Body Guard at 5 without Deep Cover or False Commander; Pretender without Deep Agent; Blame without both.",
    why: "Sergeant's own text; the Body Guard note; Assassin and Hunter each replace the third success's ending and the rulebook never combines them.",
    appliedIn: "setup.ts:setupProblems",
  },
  trapperAllSizes: {
    ruling: "Trapper adds one member to every team at every table size.",
    why: "The '8 or more' line only adds components for teams of six.",
    appliedIn: "rules.ts:teamSizeFor",
  },
  rogueReveal: {
    ruling: "Rogue Success is revealed as Rogue Success (it counts as a Success).",
    why: "It is its own printed card, and the Rogue's win needs it seen.",
    appliedIn: "mission.ts:reveal",
  },
  reverseTwoFail: {
    ruling:
      "The mission's ordinary result is worked out first (mission 4 at 7+ still needs two Fails); one Reverse flips it, two cancel.",
    why: "The rulebook states the one-Fail case only.",
    appliedIn: "mission.ts:outcome",
  },
  hunterResistanceAccuse: {
    ruling:
      "The Resistance Hunter accusing the Spy Chief correctly wins for the Resistance; a wrong accusation flips the mission to a failure.",
    why: "Erratum: the Accusation paragraph says a correct accusation flips the mission, but the Objective ('has to Accuse the spy Chief in order to secure the win') and the Early-accusation note ('a false Accusation reverses the mission') say this.",
    appliedIn: "hunter.ts:accuse",
  },
  accuseAlternation: {
    ruling:
      "After the fifth mission, accusations alternate until one is right; a Hunter may never accuse the same player twice, so it always ends.",
    why: "'Alternating between teams until a team wins' — with nothing stopping a repeat.",
    appliedIn: "hunter.ts:accuseTargets",
  },
  defectorRounds: {
    ruling:
      "The Loyalty deck is flipped at the start of rounds 3, 4 and 5 (the round = the mission being played; with Targeting, the count of missions resolved + 1).",
    why: "'At the beginning of the 3rd round and at the very start of each subsequent round.'",
    appliedIn: "game-engine.ts:beginRound",
  },
  inquisitorTiming: {
    ruling:
      "The Inquisitor acts after the 2nd, 3rd and 4th mission resolved in play order (with Targeting, by count, not by mission number), and not after a mission that ends the game.",
    why: "'Immediately after the 2nd, 3rd, and 4th mission is resolved.'",
    appliedIn: "game-engine.ts:afterMission",
  },
  sergeantSwitch: {
    ruling:
      "Switching gives the member's other card from their hand; with a three-card hand (never — Sergeant is refused with them) it would be ambiguous. The Sergeant may also pass.",
    why: "'The unplayed card becomes the played card' assumes a two-card hand.",
    appliedIn: "game-engine.ts:sergeant",
  },
} as const satisfies Record<string, Ruling>;

export type RulingId = keyof typeof RULINGS;
