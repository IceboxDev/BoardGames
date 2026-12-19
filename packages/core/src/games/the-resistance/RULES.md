# The Resistance — rules as implemented

The whole consolidated rulebook (base + The Plot Thickens + Hidden Agenda +
Hostile Intent, v1.1, `web/.../the-resistance/assets/rules.pdf`): the base game,
the **Targeting** and **Blind Spies** variants, **The Plot Thickens** and all
eight modules — Assassin, Trapper, Defector, Rogue Agent, Sergeant, Inquisitor,
Reverser and Hunter. Everything the rulebook leaves open, and the one place it
contradicts itself, is decided in `rulings.ts` (cited below as *R:* plus the ruling's id, e.g. *R:plotWindows*).

A fundamental rule: players may say anything, at any time. Character and
mission cards are never shown to anyone but the player the rules name.

## Setup

| Players    | 5 | 6 | 7 | 8 | 9 | 10 |
|------------|---|---|---|---|---|----|
| Resistance | 3 | 4 | 4 | 5 | 6 | 6  |
| Spies      | 2 | 2 | 3 | 3 | 3 | 4  |

Roles are dealt at random (seeded). The first leader is random. In the base
game every spy knows every other spy; the Resistance knows nothing.

## A round

1. **Team building.** The leader proposes a team of the mission's size
   (below), themself optional. Everyone, leader included, votes Approve or
   Reject at once. A strict majority approves; a tie rejects.
   - Rejected: the lead passes clockwise and a new team is proposed.
   - The **fifth** rejected proposal in one round: the Spies win at once.
2. **Mission.** Each team member secretly plays Success or Fail. The
   Resistance **must** play Success; a spy may play either. Only the number of
   Fails is revealed — never who played them. One Fail sinks a mission, except
   **mission 4 at 7+ players, which needs two**.
3. The lead passes clockwise; the next round begins.

| Mission | 5 | 6 | 7 | 8 | 9 | 10 |
|---------|---|---|---|---|---|----|
| 1st     | 2 | 2 | 2 | 3 | 3 | 3  |
| 2nd     | 3 | 3 | 3 | 4 | 4 | 4  |
| 3rd     | 2 | 4 | 3 | 4 | 4 | 4  |
| 4th     | 3 | 3 | 4 | 5 | 5 | 5  |
| 5th     | 3 | 4 | 4 | 5 | 5 | 5  |

## End

- Three successful missions: the Resistance wins.
- Three failed missions, or five rejected proposals in one round: the Spies win.

## Variants

- **Targeting.** The leader chooses which unplayed mission the team is for
  (team size follows it). Mission 5 can't be chosen until two missions have
  succeeded.
- **Blind Spies.** No spy reveal: a spy knows only itself.

## The Plot Thickens (`plotCards`)

15 Plot cards; a game of 5–6 uses a 7-card deck (*R:plotDeck56*), 7+ all 15.
At the start of each **round** (mission round, not each proposal) the leader
draws 1 (5–6 players), 2 (7–8) or 3 (9–10) and gives each to another player
(never themself). Plot cards are public: face up from the moment they're drawn.

| Card | Count | Kind | Effect |
|------|-------|------|--------|
| Overheard Conversation | 2 | ★ | The receiver looks at the loyalty of one adjacent player. |
| Opinion Maker | 2 | □ | Permanent: the holder reveals their vote before anyone else votes; two holders reveal together. |
| Establish Confidence | 1 | ★ | The **leader** shows their loyalty to any other player (the leader picks). |
| Open Up | 1 | ★ | The receiver shows their loyalty to any other player (leader included). |
| No Confidence | 3 | 1 | After a team is approved: reject it. Counts as a failed vote. |
| Keeping a Close Eye on You | 2 | 1 | After mission cards are played: look at one played card. One look per card per round; several cards may be looked at. |
| Strong Leader | 2 | 1 | Become leader. Declared before the leader acts (before plot cards are drawn); no second Strong Leader until a vote is taken. |
| In the Spotlight | 1 | 1 | Before any mission card is chosen: one team member plays face up. |
| Take Responsibility | 1 | ★ | The receiver takes one Plot card from any other player (*R:takeResponsibility*). |

★ = used at once, then discarded; 1 = held until used, then discarded;
□ = stays in play. When several cards could be used in the same opportunity,
seats act in order from the leader clockwise; each seat gets **one** chance and
can't come back after passing (*R:plotWindows*). What a card shows may be
talked about but never shown. "Looking at a Character card" shows **loyalty**
whenever any module is in (the Inquisitor Loyalty cards), and in the base game
the character card is nothing but its loyalty — so every look shows the
current loyalty (*R:looksShowLoyalty*).

## Modules

Modules can be combined (*R:combinations* lists what can't). Special
characters replace standard Resistance / Spy cards, so the table's split
(3/2 … 6/4) never changes.

### Assassin (`assassin`)

Commander (Resistance) and Assassin (Spy) replace one standard card of each
side. The Commander knows the spies. Three failed missions: spies win. Three
successful missions: the spies get one chance — after a public discussion, the
Assassin names one player; the Commander named = spies win, else the
Resistance wins (*R:assassination*).

Optional characters, any combination:
- **Body Guard** (Resistance): knows the Commander (and the False Commander,
  not knowing which is which). At 5 players the Body Guard needs Deep Cover or
  False Commander too.
- **Deep Cover** (Spy): not shown to the Commander.
- **Blind Spy** (Spy): doesn't see the other spies, isn't seen by them; the
  Commander still sees them.
- **False Commander** (Spy): appears as the Commander to the Body Guard.

### Trapper (`trapper`)

The leader puts one more player on every team than the mission needs. After
cards are played the leader takes one played card, looks at it and sets it
aside (it counts for nothing); the rest are shuffled and revealed. The leader
may talk about the card but never show it.

### Defector (`defector`)

Two Defectors (one Resistance, one Spy) replace one standard card of each
side. In the reveal the spy Defector is shown to the spies but sees nothing.
At the start of rounds 3, 4 and 5 one card of the Loyalty deck (3 No Change,
2 Change Allegiance) is flipped; Change Allegiance secretly swaps the two
Defectors' loyalties — for everything, victory and mission cards included.
Variant `defectorsKnow`: the two Defectors know each other.

### Rogue Agent (`rogue`)

A Resistance Rogue and/or a Spy Rogue replace standard cards (`rogues`:
resistance / spy / both). The Spy Rogue neither sees nor is seen by the spies
(nor by the Commander). After a team is approved the leader gives the Watch
token to a team member (not on the first two approved missions at 5–6). Every
member holds Success / Fail / Rogue Success; only the Resistance Rogue may play
Rogue Success (a Success, revealed as Rogue Success, *R:rogueReveal*), and not
while holding the Watch token.
- The Resistance Rogue wins **alone** at once on the third success if they
  played Rogue Success on it and on at least one earlier mission.
- The Spy Rogue wins **alone** at once on the third failure if they played Fail
  on it and on at least one earlier mission.
- Otherwise a Rogue shares their side's win as a partial victory.
- A Rogue win skips the Assassination and the Hunter's Accusation.

### Sergeant (`sergeant`)

During team building the leader makes one team member (not themself) the
Sergeant. Mission cards are played face down in front of each member; before
they are gathered the Sergeant may make one other member switch (their
unplayed card becomes the played one) and then sees the card that member had
chosen. Comes before Keeping a Close Eye on You; can't touch a card In the
Spotlight. Not playable with modules that add mission cards (Rogue, Reverser,
Hunter at 7+) (*R:combinations*).

### Inquisitor (`inquisitor`)

The player on the first leader's right starts with the Inquisitor token. Right
after missions 2, 3 and 4 are resolved, its holder examines one player's
loyalty; the examined player takes the token. Nobody who held it can be
examined. The holder is public; what they saw is not.

### Reverser (`reverser`)

A Resistance and/or a Spy Reverser (`reversers`). Every member holds
Success / Fail / Reverse; only Reversers may play Reverse; the Spy Reverser
may not play Fail. One Reverse flips the mission's result; two cancel out
(*R:reverseTwoFail*). Optional `spyReverserHidden`: the Spy Reverser isn't shown
in the reveal.

### Hunter (`hunter`)

Characters by table: 5 — R Chief, R Hunter, S Chief, S Hunter, 1 R; 6 — +1 R;
7 — +1 S; 8 — second R Chief; 9 — +1 R; 10 — second S Chief. The spies see
each other and know their Chief(s); at 8+ the Resistance Chiefs know each other.
- **Investigator token:** during team building the leader gives it to a player
  not on the team and not themself (not on mission 5).
- **Mission cards at 7+:** everyone holds Success / Fail / Chief Fail; only the
  Spy Chief may play Chief Fail and may not play Fail. Chief Fails count as
  Fails (mission 4 at 7+ still needs two). At 5–6 the Spy Chief plays normal
  Fails.
- **Early accusation** (once a game): when the Spy Chief fails a mission (5–6:
  a Fail by the Spy Chief; 7+: any Chief Fail on a failed mission), the Spy
  Hunter may reveal and accuse before the investigation. The Resistance Chief
  = spies win; otherwise the mission flips to a success and play goes on with
  the Spy Hunter known.
- **Investigation:** after a success the leader, after a failure the
  Investigator, investigates one other player, who shows a Loyalty card —
  Chief / Not a Chief at 5–6, Resistance Chief / Spy Chief / Not a Chief at 7+.
  It waits behind an accusation.
- **Accusation:** on the third success the Resistance Hunter reveals and accuses
  a player of being the Spy Chief: right = the Resistance wins, wrong = the
  mission flips to a failure (*R:hunterResistanceAccuse*). On the third failure
  the Spy Hunter accuses a player of being the Resistance Chief: right = the
  spies win, wrong = the mission flips to a success. After the fifth mission a
  wrong accusation passes the turn to the other Hunter until someone is right
  (*R:accuseAlternation*).
- Optional characters: **Dummy Agent** (R; may show Chief / Resistance Chief
  when investigated, is not the Chief when accused), **Coordinator** (R; known
  to the Resistance Chiefs; shows Not a Chief; accused by the Spy Hunter =
  spies win), **Deep Agent** (S; doesn't see the spies, they see them),
  **Pretender** (R; looks like the Deep Agent to the spies). Optional **Blame**
  (with Deep Agent + Pretender), once a game, before a vote: the Deep Agent
  reveals and blames a player; the Pretender blamed = they swap cards and
  loyalties, otherwise the Deep Agent is simply known.

## Reveal

The reveal is data (`reveal.ts`): for each seat, who it sees and as what,
built from every in-play module's script. A seat's knowledge is a list of
`{ seat, as }` sightings — "a spy", "the Commander or the False Commander",
"the spy Chief", "the Deep Agent (or the Pretender)" — never more than the
script shows.

## Implementation notes

- Each proposal uses up one leadership, rejected or not, so the leader of the
  k-th proposal of the game is `(firstLeader + k) mod n` (`rules.ts:leaderOf`);
  Strong Leader moves the lead and the count continues from the new leader.
- Voting and missions are simultaneous: `getActivePlayer` is `-1`, bots submit
  the moment the phase opens and stay hidden until every person has. So are
  plot windows when several seats hold a playable card.
- Player views never carry another seat's mission card or character; looks
  (plot cards, Inquisitor, investigation, the Sergeant, the Trapper) reach only
  the looker. Characters appear to all only after the game. The replay log
  (`record.ts`) carries everything.
- Table talk is a game action (`say`), public, kept in the record.

## The Solver's model (`solver/`)

Exact inference over every set of spies (C(n, spies) ≤ 210 worlds). The game's
own rule (the Resistance only plays Success) is always hard. Behavioural
assumptions (`solver/assumptions.ts`) are each off / lean / always; a record
that breaks an "always" rule is re-read with that rule relaxed and the
contradiction is reported. Spies never coordinate their cards — they can't
agree at the table who plays Fail — so two spies on a team may double-fail;
the Solver blames the two-spy proposal, not the cards.

With modules, a world is still a set of STARTING spies — the special
characters only add evidence (`solver/evidence.ts`, `recordEvents` in
`posterior.ts`):
- **Counted cards** follow the rules above: a Chief Fail is a Fail, a Rogue
  Success can only be a Resistance Rogue's, a Reverse says nothing about its
  player's side (both Reversers hold one), a mission's success is
  `finalSuccess` (Reverse and Hunter flips applied).
- **Looks** (Keeping a Close Eye, the Sergeant, the Trapper, In the
  Spotlight) are known cards for whoever saw them; the Sergeant's target is
  read as the card it CHOSE (the counted one is its opposite), and a
  set-aside card isn't counted but still says who could play it.
- **Loyalties** seen by Overheard Conversation, Open Up, Take Responsibility,
  the Inquisitor or an investigation (Chief / Not a Chief proves nothing about
  the side) are certainties for the viewer; revealed Hunters and a blaming
  Deep Agent are certainties for everyone.
- **Defector:** while the loyalties are swapped (an odd number of Change
  Allegiance cards), one Fail by a seat that started Resistance is allowed at
  a cost (`SLACK_WEIGHT`); looks taken then aren't used, nor looks at the two
  seats a Blame swapped.
