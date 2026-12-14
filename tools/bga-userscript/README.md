# BGA bridge userscript

Relays a live Board Game Arena table into the BoardGames site's "Connect to
BGA" view. One script, `boardgames-bga-bridge.user.js`, for every bridged
game; it tells the game from the BGA URL (`/…/sevenwonders`, `/…/connectfour`)
and keeps a server URL + token per game:

| BGA game | Our game | Where it shows |
|---|---|---|
| `sevenwonders` | 7 Wonders | the read-only 7 Wonders board |
| `connectfour` | Connect 4 | the analysis board, live (solver chips, grades, side lines); each finished table is saved to Connect 4's Match History → "BGA tables" |

The server side is a dumb relay (`/api/bga-ingest`); each game's adapter
(`@boardgames/core/games/<game>/bga/adapter`) turns BGA's events into our
model. Connect 4's is also run by the server, once, to save the finished
table. `seven-wonders-bridge.user.js` (version 2) is replaced by this script:
remove it from Tampermonkey — two bridges on one page send every event twice
(harmless, but wasteful). Its 7 Wonders token carries over.

## What it does (and doesn't)

- **Reads only.** It hooks `gameui.notifqueue.onNotification` and copies
  `gameui.gamedatas` — state BGA already delivers to your browser — and
  forwards it to **your own server** with `GM_xmlhttpRequest`.
- **Sends nothing to BGA** and **plays no moves** (today): it observes tables
  you are seated at or allowed to watch. BGA's admins have confirmed by email
  that playing their games through your own UI (a reskin) is fine; they just
  won't support it, so keeping up with their changes is on us.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) (or Violentmonkey).
2. Create a new userscript and paste `boardgames-bga-bridge.user.js`
   (or open the raw file and let Tampermonkey pick it up).
3. On the site, open the game's **Connect to BGA** (7 Wonders: Multiplayer →
   Connect to BGA; Connect 4: the Companion card) → **Bridge my BGA table**.
   Copy the **ingest URL** and **token** it shows.
4. Open a table of that game on BGA, then in Tampermonkey's menu run **"Set
   bridge server URL + token (this game)"** and paste both. Each game keeps
   its own.
5. Reload the table. A small badge appears bottom-right:
   - gray `waiting for game…` — game UI not loaded yet
   - green `bridging · N sent` — relaying
   - red `bridge error — retrying` — server unreachable / token invalid
   - click the badge to pause/resume

## Behavior notes

- **Primary capture is a WebSocket tee** installed at `document-start` on
  `unsafeWindow.WebSocket`. BGA's realtime notifications arrive on that socket
  before any `gameui` API sees them, and `gameui.notifqueue`'s internals are
  undocumented and version-dependent. Frames are forwarded as
  `{kind: "notif", payload: {source: "ws", url, data}}`.
- `gameui.gamedatas` is polled separately and sent once as the full-state
  checkpoint (`kind: "gamedatas"`). A `notifqueue.onNotification` hook is
  installed opportunistically *if* that method exists on your BGA build,
  tagged `source: "notifqueue"`.
- The script must run **inside the game iframe** (that's where `gameui`
  lives), so it deliberately does not set `@noframes`.
- Events are batched (~750 ms) and retried with backoff. On HTTP 401 it
  re-sends a fresh checkpoint once the session is re-created.
- Sessions are ephemeral. If the badge goes red after a deploy/restart,
  re-open "Connect to BGA", re-create the bridge session, and paste the new
  token via the Tampermonkey menu.
- **"Diagnose bridge"** (Tampermonkey menu) reports whether `gameui`,
  `gamedatas`, and `notifqueue` were found, whether the WebSocket tee is
  installed, how many frames were seen, and the last delivery error. Run this
  first whenever nothing shows up.

## Connect Four: what's known

From a real capture (2026-12-12, `packages/core/src/games/connect-4/bga/fixtures/real-capture.jsonl`,
names and ids anonymised — the raw capture also holds players' countries,
ratings and awards, so never commit one unedited):
a disc is `playDisc {player_id, x, y}` with `x` the column from 1 and `y` the
row from 1 at the top; `board_size` is rows then columns as digits ("67",
"89", "1010"); Red (`ff0000`) moves first; a four ends with `won` and state 99;
the table id is in each packet's channel; table option 101 is the opening rule
and state 13 `playerTurnOrSwap` is the keep / switch choice (`playDisc` or
`swapPieces`). Not captured yet: a game with a switch and a resignation — the
adapter reads those defensively and the live view lists anything it couldn't
read ("Unread BGA event: …").

## Play on BGA without a BGA tab (Connect Four)

The Companion's **Play on BGA** tab doesn't need this script: our server talks
to BGA directly (`packages/server/src/lib/bga/`). What it uses, all seen in a
recorded session on 2026-12-13 and re-checked from plain Node:

- **Sign in:** `POST /account/auth/loginUserWithPassword.html` (`username,
  password, remember_me, request_token`). We keep only the cookies it sets.
- **Every page** carries `requestToken: '…'` (sent back as `X-Request-Token`
  with `X-Requested-With: XMLHttpRequest`) and `globalUserInfos={…}` (user id,
  name, `centrifuge_cred` for the socket), plus the socket endpoints.
- **Matchmaking:** `POST /lobby/lobby/updateGamePreferencesNew.html`
  (`game=1186&gamemode=realtime&prefs=[{"id":100|101,"type":"flex","value":…}]`
  — a preference, not a requirement), then `POST
  /lobby/lobby/requestMatchmaking.html` (`game=1186&gamemode=realtime&ranking=simple`)
  → `{estimated_time, launched}`. Cancel: `cancelMatchmaking.html` (not yet
  exercised live).
- **Socket:** Centrifugo (`wss://ws-x3.boardgamearena.com/connection/websocket`),
  connect frame `{connect:{data:{user_id,username,credentials},name:"js"}}`;
  `/player/p<id>` pushes `matchmakingStatusUpdate` and `matchmakingGameStart
  {table_id}`; `/table/t<id>` carries the game. Node's built-in WebSocket works
  (no Origin needed).
- **Table:** `/table/table/tableinfos.html?id=` (players by `table_order`,
  options, `gameserver` once it plays — no colours: Red is whoever is first to
  move); `/<srv>/connectfour/connectfour/notificationHistory.html?table=&from=1&privateinc=1&history=1`.
- **Move:** `/<srv>/connectfour/connectfour/playDisc.html?lock=<uuid>&x=<col from 1>&table=<id>`.
- **Flexible / Locked:** each preference is `{"id","type","value"}` with type
  `flex` (BGA's "FLEXIBLE": may join a table with another value) or `strict`
  ("LOCKED": exact match only); BGA also knows `complex` (a priority per
  value, used for reputation and languages). `getGamePreferencesNew.html`
  reads them, and both calls answer `time`, the expected wait in seconds.
- **Accepting a found game:** after `matchmakingGameStart` the table sits in
  status `setup`; each player calls `/table/table/acceptGameStart.html?table=`
  (or `refuseGameStart.html`). `tableinfos` shows who has: `players[id].decision`
  is `"1"` once accepted. Both accepted → status `play` with a real
  `gameserver`; a refusal or a missed accept comes back as
  `reload_reason: "cancelGameStart"`.
- **Clocks:** each `gameStateChange` has `args.reflexion.total` (player id →
  seconds left); `updateReflexionTime {player_id, delta, max}` is the per-move
  increment, capped at `max`. The active player's clock runs.
- **Resign:** `/table/table/concede.html?src=menu&table=<id>` (from BGA's
  in-game menu code; not yet seen in a capture).
- **Rematch:** `createnew.html?game=1186&rematch=<finished table>` → `{table}`
  (a new invite table). The opponent gets `proposeRematch` on `/player/p<id>`
  (`args.table_id`, `suggestion_text.args.player_name`); they accept with
  `joingame.html?table=` or refuse with `refuseInvitation.html?table=`. A
  real-time invite table's creator starts it (`startgame.html?table=`), then
  both accept as for matchmaking. From BGA's game-page code; not yet seen live.

## Capture mode: what your browser sends to BGA

For building send-side features (playing from our board, queueing from the
Companion card) we need BGA's outgoing calls, not just its notifications.
Tampermonkey menu → **"Capture mode: record everything to a local sink"**
(URL `http://localhost:3999/ingest`), then reload. While it's on (purple
badge `capturing · N sent`):

- **every** BGA page records, the lobby included, not just bridged games;
- besides BGA's notifications and `gamedatas`, it records each request the page
  makes (`fetch`, XHR — BGA's own ajax calls —, beacons) with its response,
  each WebSocket frame the page sends, and each page opened (`via: "page"`);
  the sink tallies them as `out:xhr`, `out:ws`, …;
- secrets are masked in the page before anything is sent: cookie / auth /
  request-token headers, and any field named like a token, password, email,
  session or credential (`"[masked:<length>]"`). Responses can still hold other players'
  names and profile details, so a capture stays local until it's anonymised.

Turn it off from the same menu item ("Capture mode: ON — turn off") to get
the normal bridge back.

### What a capture showed (2026-12-13, one 7×6 game, from the table page)

- **A move** is one GET:
  `/<server>/connectfour/connectfour/playDisc.html?lock=<fresh uuid>&x=<column from 1>&table=<id>`
  with the session cookie and two headers, `X-Request-Token` (the page's
  request token) and `X-Requested-With: XMLHttpRequest`; the answer is
  `{"status":1,"data":{"valid":1}}`. `<server>` is the table's game server
  (`/11/` here), in the table page's URL.
- `wakeup.html?myturnack=true` acknowledges "your turn" (optional).
- **History**: `notificationHistory.html?table=<id>&from=<packet>` returns
  past notification packets: a joining client can read the real move order
  instead of guessing it.
- **Realtime socket**: its first frame is `connect` with
  `data: {user_id, username, credentials}`, then subscriptions to
  `/table/t<id>`, `/player/p<id>` and others.
- At the end: `tableinfos.html` and `tableratingsupdate.html`.
- No captcha or bot challenge during play. Not seen yet: the lobby / queueing
  (the capture started at the table), a switch, and logging in.

## Capturing fixtures (do this before trusting the adapter)

The checked-in fixture (`packages/core/src/games/7-wonders/bga/fixtures/sample-game.json`)
is **synthetic** — the notification type names and `gamedatas` keys in the
adapter are guesses until validated against a real table.

```bash
node tools/bga-userscript/capture-sink.mjs bga-capture.jsonl 3999
```

Point the userscript's ingest URL at `http://localhost:3999/ingest` (any token
value works — the sink is unauthenticated and local-only), open your BGA
table, and play a few turns. The sink prints a live tally of the
notification types it sees and appends every event to the JSONL file. Feed
that file back into the adapter's fixtures and tests.
