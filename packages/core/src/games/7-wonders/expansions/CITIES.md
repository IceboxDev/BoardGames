# Cities (2nd edition) — rules transcription

Source: the official rulebook `7CI_EN02_Rules.pdf` and the "Description of New Effects"
sheet `7CI_EN02_Effects_Description.pdf` (Repos Production press kit, 2020 edition).
Card data: `cities.ts`. Gaps the rulebook leaves open are listed under **Rulings**.
The team variant (4 or 6 players) is not implemented.

## Components

- 2 Wonder boards: **Byzantium** and **Petra** (only with this expansion).
- 42 Black cards (14 per Age).
- 4 Diplomacy tokens.
- 26 Debt tokens (22 × −1, 4 × −5: change only).

## Setup

1. Shuffle each Age's Black cards; take **as many as there are players** per Age; the
   rest leave the game.
2. Purple cards: draw players + 2 (as in the base game).
3. Shuffle the Black cards into their Age decks.

## Gameplay changes

### A. Extra turn

Each Age deals **8** cards per player (not 7), so every Age has one more turn. As usual
the last card of each hand is discarded. (With Armada as well: **9** cards.)

### B. Losing Coins and Debts

- Some Black cards make **every other player lose Coins**. Losses happen **at the end of
  the turn**, after everyone has played and paid, and **after all gains**.
- For each Coin you do not lose, take a **−1 Debt**. You may take Debt even with enough
  Coins, and may split a loss between Coins and Debt.
- Debt is never repaid; each Debt is −1 VP at the end.

### C. Diplomacy

- Some Black cards (and Byzantium) give a Diplomacy token.
- At the next Resolution of Military Conflicts you **do not take part**: no tokens.
  Your two neighbours count as adjacent to each other and fight normally.
- The token must be used at the first resolution after you got it, even if you would
  have won; it is then discarded. With several tokens you still discard only one per
  resolution.
- If only 2 players take part, they fight **once** and take one token each.

## End of game

Score as the base game; Black cards add their points; each Debt is −1 VP. Science
scores n² per kind for any n.

## Card effects (by kind)

- **Points**: City Gates 4, Tabularium 6, Capitol 8.
- **Points per Victory token of a value**: Cells (2 per 1), Guardhouse (3 per 3),
  Prison (4 per 5 — the printed card; the mod's text says 5, see Rulings).
- **Diplomacy + points**: Residence, Consulate, Embassy.
- **Coins, others lose**: Opium Stash, Opium Den, Opium Distillery.
- **Others lose + points**: Hideout, Lair, Brotherhood.
- **Others lose per token / stage**: Sepulcher and Cenotaph (1 per Victory token), Chamber
  of Builders (1 per Wonder stage).
- **Raiders**: Raider Camp / Fort / Garrison take a Victory token (1 / 3 / 5) and give each
  neighbour a −1 Debt.
- **Copy a neighbour's science symbol** at the end: Pigeonhole, Band of Spies, Torture
  Chamber.
- **Trade**: Smuggler's Cache (1 Coin less for a neighbour's Wonder starting resource),
  East / West Clandestine Wharf (once per turn, 1 Coin less from the right / left
  neighbour).
- **Production**: Secret Warehouse (once per turn, one extra unit of a resource you
  already produce), Black Market (once per turn, one resource you do not produce).
- **Shields**: Militia 2, Mercenaries 3, Contingent 5.
- **Coins, neighbours gain**: Dive, Gambling Den. **Everyone else gains + points**:
  Customs, Trade Center, Mint.
- **Forging Agency**: build one Age card from the discard free at the end of the turn.
- **Architect Firm**: Wonder stages no longer cost resources (Coins still paid).
- **Memorial**: 2 Coins per Defeat token, then discard them all.
- **Slave Market / Secret Network**: Coins per Victory token / Black card, plus points.

(Exact costs, chains and numbers: `cities.ts`.)

## Rulings

- **Coin loss is a simultaneous choice** after the turn's other effects: each affected
  player chooses how many Coins to pay (0 … the loss, capped by their Coins); the rest
  becomes Debt. Several losses in one turn are summed into one choice.
- **"Neighbours" for the Raiders' Debt** are the two players beside you, whether or not
  they hold Diplomacy. The Debt is taken directly (it is not a Coin loss).
- **Diplomacy skips the player, not the seat**: with several adjacent diplomats, the
  nearest non-diplomat on each side fights. If every player but one, or every player,
  holds Diplomacy, there is no conflict that Age.
- **Copying a neighbour's science** uses the symbols on the neighbour's Green cards only
  (not wonders, leaders or islands), chosen at its best at scoring.
- **Prison scores 4 VP per 5-point Victory token**: the printed laurel is 4; a
  transcription of its text says 5. The printed card wins: the official sheet scores
  "the number of victory points shown" (owner, 2026-12-15).
- **"Once per turn" production / discounts** reset every turn, including the Leaders
  Recruitment turn.

Engine rulings (2026-12-15):

- **A seat with no Coins** facing a loss takes it all as Debt without being asked.
- **Without Cities** (Armada's Taxes and Pirates alone), a Coin loss you cannot pay is
  simply lost: there is no Debt.
- **The Coin-loss choice is its own simultaneous step** after the turn (after Islands,
  builds from the discard and Berenice), shown to everyone as `coin-loss` in the log.
