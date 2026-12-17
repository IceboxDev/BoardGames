# Leaders (2nd edition) — rules transcription

Source: the official rulebook `7LE_EN02_Rules.pdf` and the "Description of New Effects"
sheet `7LE_EN02_Effects_Description.pdf` (Repos Production press kit, 2020 edition).
Card data: `leaders.ts`. Anything the rulebook leaves open is listed under **Rulings**
with the reason; nothing else here is invented.

## Components

- 2 Wonder boards: **Roma** and **Abu Simbel** (only with this expansion).
- 55 Leader cards in 3 decks: **Standard** (34), **Expert** (15), **Cities** bonus (6,
  only when Cities is also played). A Leader's cost is always paid in Coins.
- Coins worth 6 (no rules effect).

## Setup

As the base game, except every player starts with **6 Coins** (not 3).

## Selection phase (once, before Age I)

1. Deal **4** Leaders to each player at random (the rest go back to the box).
2. Everyone simultaneously keeps 1 face down, then passes the rest to the neighbour on
   their **right**.
3. Repeat until each player has kept 4 Leaders.

The rulebook recommends Standard only for first games, then Standard + Expert.

## Recruitment phase (start of each Age)

Before the Age's first turn, everyone simultaneously plays one of their Leaders in one of
three ways:

- **Recruit**: pay its cost in Coins (to the reserve) and place it face up; its effect
  applies from now on. A cost marked **A** is the current Age (1 / 2 / 3).
- **Build a Wonder stage** with it, following the normal rules (resources, buying from
  neighbours).
- **Sell** it for 3 Coins.

Unplayed Leaders stay face down for the next Recruitment. In **Age III** each player has
2 Leaders: play one, return the other to the box (with **Roma Night**, keep it).

## End of game

Score as the base game; Leaders add their points. Science: n identical symbols score n²
(more than 4 of a kind is possible).

## Leader effects (by kind)

Standard:
- Build all Purple cards free (Ramses) · recruit later Leaders free (Maecenas) · once per
  turn buy any resource from the reserve for 1 Coin (Bilkis) · +2 Coins per Military
  Victory token gained (Nero) · +2 Coins per Yellow card built (Xenophon) · +2 Coins per
  card built free through a chain (Vitruvius) · pay 1 fewer resource (your choice) for
  cards of a colour (Archimedes green, Leonidas red, Hammurabi blue) or Wonder stages
  (Imhotep).
- End scoring: 2 VP per Wonder stage (Amytis); VP per card of a colour (Phidias, Hypatia,
  Pericles, Varro, Praxiteles, Nebuchadnezzar, Hiram); VP per complete colour set
  (Justinian, Plato); +1 VP per Military Victory token (Alexander); +3 VP per set of the
  3 science symbols (Aristotle); +1 VP per 3 Coins (Midas); flat VP (Sappho, Zenobia,
  Nefertiti, Cleopatra).
- Solomon: at the end of the turn he enters play, build one discarded card for free.
  Croesus: take 6 Coins. Hannibal / Caesar: shields. Euclid / Pythagoras / Ptolemy: a
  science symbol.

Expert: Nitocris (a Military Victory token for the current Age), Telesilla (discard all
your Defeat tokens; every other player discards one of their Victory tokens, their
choice), Berenice (once per turn, +1 Coin when you gain Coins from the reserve),
Hatshepsut (+1 Coin once per turn per neighbour you buy from), Tomyris (your Defeat
tokens go to the winning neighbour), Aganice (replace one science symbol at the end),
Enheduanna (an extra copy of your most numerous science symbol), Cynisca (6 VP with no
Defeat tokens), Agrippina (7 VP if she is your only face-up Leader), Gorgo (VP per pair of
identical Victory tokens, equal to the token value), Makeda (5 VP with more Coins than
each neighbour), Phryne / Eurypyle / Cornelia / Theano (5 VP with more cards of a colour
than each neighbour).

Cities bonus: Arsinoe (take 4 Coins; everyone else loses Coins equal to the Age),
Octavia (+2 Coins per Wonder stage you build; everyone else loses 1), Caligula (once per
Age build a Black card free), Diocletian (+2 Coins per Black card built), Aspasia (a
Diplomacy token), Darius (1 VP per Black card).

## Wonders

- **Roma Day**: no starting resource; recruit every Leader free.
- **Roma Night**: no starting resource; your Leaders cost 2 fewer Coins, your neighbours'
  1 fewer. A stage draws 4 Leaders from the box into your hand; a stage recruits an extra
  Leader at once (paying its cost).
- **Abu Simbel**: a stage lays one of your recruited Leaders face down on the board (its
  effect is lost) and scores double its cost at the end (6 VP for an Age-cost Leader).

(Exact stage costs and effects per side: `wonders.ts`.)

## Rulings

- **"Once this symbol enters play"** effects apply to the rest of the game; **"at the end
  of the game"** effects score once. **"As soon as"** effects happen at once on recruit.
- **Recruitment is a turn.** It is resolved like any other turn: everyone reveals
  together, then pays, then effects resolve in the base order (so Solomon's free build
  happens at the end of the Recruitment turn, like Halikarnassos).
- **Cost discounts** (Roma Night, its neighbours' discount) never go below 0.
- **Telesilla's victim chooses** which Victory token to give up (a pending choice; the
  token values matter for Gorgo and the Cities token scorers).
- **Aganice / Enheduanna** and every other "choose a symbol at the end" effect are taken
  at their best for the player at scoring time — the choice has no other consequence.
- **Agrippina counts** face-up Leaders in the city; a Leader laid face down by Abu Simbel
  does not count.
- **Aspasia scores 2 VP** besides her Diplomacy token: the printed card shows both
  (dove + a 2 laurel); the effects sheet only describes the token. The printed card
  wins, as with Residence / Consulate / Embassy, which pair Diplomacy with points
  (owner, 2026-12-15).
- **Selling a Leader** counts as selling a card for Armada's sell rule (3 Coins or a
  free Yellow Fleet step).

Engine rulings (2026-12-15, written with the engine; the rulebook leaves these open):

- **The draft's last Leader** is the single card passed to you after the third pick; it
  is kept without a choice. The Age I hand stays face down until the draft ends.
- **A sold or buried Leader goes back to the box**, never to the discard pile, so
  Solomon, Forging Agency and Halikarnassos only ever build Age cards.
- **Military Victory tokens** (Alexander, Gorgo, Nero, the Cities token scorers) are
  conflict wins, Raider tokens, Nitocris' token and Edifice's Victory tokens. Telesilla's
  victim gives up one token from conflicts, Raiders or Nitocris (not an Edifice token).
- **Cynisca** counts Military Defeat tokens only; Naval Defeats (Armada) do not stop her.
- **Berenice** pays her Coin at the end of a turn in which you gained Coins from the
  reserve in any way (a sale, a card, a Fleet space, Hatshepsut, …); Coins from
  neighbours' trades and the end-of-Age wars do not count.
- **Hatshepsut** pays for each neighbour you paid at least 1 Coin in the turn's build.
- **Caligula's free Black card** is spent only when nothing else (Olympia, Ramses) makes
  the card free.
- **"Once per turn" effects** (Bilkis, the Clandestine Wharfs, Secret Warehouse, Black
  Market, the Emporiums) apply to each payment: Babylon's seventh card is its own build
  and may use them again.
- **Roma Night's extra recruit** may be passed. In Age III its owner keeps the unplayed
  Leader for it.
- **Recruitment is turn 0** of an Age: Olympia's "first card of the Age" is the first
  Age card, on turn 1.
