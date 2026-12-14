# Connect 4 — rules and table rulings

Two players. **Red moves first**, and each game's opener holds Red; colours are
not seats (`types.ts` `Colour`, `GameState.seatColour`): an opening rule can
hand Red to the other seat. Moves record both the disc's colour and the seat
that placed it (the swap rule's opener places a Yellow disc too).

## Classic

- The board is `columns × rows`. Classic is **7×6**; tables can also choose
  **6×5**, **8×7**, and Board Game Arena's big boards **9×8**, **8×9**, **9×9**
  and **10×10** (`manifest.ts` `BOARD_SIZES`). BGA names sizes rows × columns,
  so its "8x9" is our 9×8 (9 wide) and its "6x7" our classic.
- On your turn, drop one disc into any column that isn't full. It falls to the
  lowest empty cell.
- Four (or more) of your discs in a line — horizontal, vertical or diagonal —
  wins at once.
- A full board with no four is a **draw** (`reason: "full"`).

## Opening rules (`opening: "none" | "pie" | "swap"`)

Moving first is an edge (on 7×6 a won game), so an opening rule makes the
opener keep it even.

- **Pie**: the opener drops one Red disc; then the other player chooses —
  **switch** (they take Red, the opener plays on as Yellow: Yellow moves next)
  or **keep**.
- **Swap**: the opener places three discs, Red, Yellow, Red (`openingStage:
  "placing"`); then the other player switches or keeps (`"choose"`). Yellow
  moves next either way, by whoever holds it.
- Pops are not allowed during an opening stage; resigning is.
- The choice is a game action (`switch` / `keep`, by the choosing seat only),
  recorded as `GameRecord.decision {after, seat, switched}`. Analysis grades it
  on the position it was made in, and leaves the opening discs out of each
  player's record (they're placed for balance, not to win).
- In a series every game starts afresh: the next opener holds Red, the rule
  applies again.
- AI (`ai-opening.ts`): the opener places for the most balanced position its
  tier can judge (Oracle exactly where the solver reaches); the chooser takes
  whichever colour its judgement prefers.

## PopOut (Hasbro variant, `popOut: true`)

- On your turn, either drop a disc, or **pop** one of **your own** discs out of
  the bottom row. Everything above it in that column moves down one cell.
- A pop can complete fours for either colour.
  - Only the opponent's four → the opponent wins.
  - Both colours at once → **ruling: the popper wins.** The official sheet we
    found doesn't settle this; it's the common house reading.
- A full board doesn't end the game; pops stay legal.
  - If the side to move has no legal move (a full board and no disc of theirs
    on the bottom row), the game is drawn (`reason: "stalemate"`).
- **Ruling:** the same position (board + side to move) occurring for the third
  time draws (`reason: "repetition"`).
- **Ruling:** a game still going after 300 moves is drawn (`POPOUT_MOVE_CAP`,
  `reason: "move-cap"`), a backstop behind the repetition rule.

## Series (`bestOf: 1 | 3 | 5`)

- Game 1 opens with `firstPlayer` (Red, Yellow, or seeded random); after that
  the opener alternates every game.
- A drawn game counts for nobody. The series ends as soon as the leader can't
  be caught; a level series after the last game is a draw.
- Between games the finished board stays up. Either person starts the next
  game; it starts by itself after 8 s (`BETWEEN_GAMES_MS`), so a player who
  walks away can't stall it.

## Resigning

Any person may resign the game in progress at any time, even on the other
side's turn. The opponent wins that game; a series goes on if it's not decided.
AI seats never resign.

## Assists (`assists: true`)

Hints, the evaluation bar and post-game move grades come from the solver
running in the viewer's browser: exact on 6×5 and 7×6 from the first disc
(opening books), on 8×7 from mid-game, and on the big boards in the endgame
(≤ 38 empty cells); before that the big boards show the search's **estimate**
(a lean, never a proven result). With assists off the game-over screen shows
no grades either. Hints are off during an opening stage. Connect 4 has no hidden information, so this is
an honour system, not a security boundary: turning assists off hides the
buttons, it can't stop anyone running a solver.
