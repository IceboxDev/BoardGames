#include "sw/infoset.hpp"

#include <algorithm>
#include <cmath>

#include "sw/architect.hpp"
#include "sw/cards.hpp"
#include "sw/rules.hpp"
#include "sw/prof.hpp"
#include "sw/xengine.hpp"

namespace sw {

namespace {

HistPlay playOf(const Move& m, uint8_t card) {
  HistPlay p;
  p.card = card;
  switch (m.kind) {
    case MoveKind::PlayCard: p.kind = 0; break;
    case MoveKind::BuildWonder: p.kind = 1; break;
    case MoveKind::Discard: p.kind = 2; break;
    case MoveKind::PickDiscard: p.kind = 0; break;  // taken from the pile face up
    case MoveKind::SkipPending: p.kind = 3; break;
    case MoveKind::Recruit: p.kind = 0, p.card = m.arg, p.leader = true; break;  // face up
    default: p.kind = 3, p.card = 0; break;  // the other expansion choices move no card
  }
  if (m.leaderCard && (m.kind == MoveKind::BuildWonder || m.kind == MoveKind::Discard)) p.leader = true;
  return p;
}

// The card a selection or pending move uses (its LEADERS id for a Leader).
uint8_t moveCard(const GameState& st, int seat, const Move& m) {
  if (m.kind == MoveKind::PickDiscard) return st.discard[m.card];
  if (m.kind == MoveKind::SkipPending) return 0;
  if (m.leaderCard) return m.card;
  if (m.kind != MoveKind::PlayCard && m.kind != MoveKind::BuildWonder && m.kind != MoveKind::Discard) return 0;
  return st.hands[seat][m.card];
}

// Remove one `card` from a pile count table; false when none is left.
bool takeFrom(int* count, uint8_t card) {
  if (count[card] <= 0) return false;
  count[card]--;
  return true;
}

}  // namespace

namespace {

int kindOf(const Move& m) {
  return m.kind == MoveKind::PlayCard ? 0 : m.kind == MoveKind::BuildWonder ? 1 : 2;
}

bool sameCards(std::vector<uint8_t> a, std::vector<uint8_t> b) {
  if (a.size() != b.size()) return false;
  std::sort(a.begin(), a.end());
  std::sort(b.begin(), b.end());
  return a == b;
}

bool removeCard(std::vector<uint8_t>& v, uint8_t c) {
  for (size_t i = 0; i < v.size(); i++)
    if (v[i] == c) {
      v.erase(v.begin() + long(i));
      return true;
    }
  return false;
}

}  // namespace

void recordReveal(History& h, const GameState& st) {
  if (st.xflags) {
    // The draft: keep the deal (the truth; see History::hasDeal). The Coin-loss
    // step moves no card. A Recruitment turn is turn 0.
    if (st.step == XStep::Draft) {
      bool first = true;
      for (int i = 0; i < st.n; i++) first = first && st.draftCount[i] == DRAFT_HAND;
      if (first && !h.hasDeal) {
        h.hasDeal = true;
        for (int i = 0; i < st.n; i++)
          for (int k = 0; k < DRAFT_HAND; k++) h.deal[i][k] = st.leaderDraft[i][k];
      }
      return;
    }
    if (st.step == XStep::CoinLoss) return;
  }
  GameState snap = st;  // the table before anyone picked this turn
  for (int i = 0; i < st.n; i++) snap.hasSelection[i] = false;
  snap.phase = Phase::Selecting;
  h.snaps.push_back(snap);
  HistTurn t;
  t.age = st.age;
  t.turn = st.turn;
  for (int i = 0; i < st.n; i++) {
    const Move& m = st.selections[i];
    t.plays[i] = playOf(m, st.xflags ? moveCard(st, i, m) : st.hands[i][m.card]);
  }
  h.turns.push_back(t);
}

void recordPending(History& h, const GameState& st, int seat, const Move& m) {
  HistPending p;
  p.age = st.age;
  p.seat = uint8_t(seat);
  p.halikarnassos = st.pendingQueue[0].kind == PendingKind::Halikarnassos;
  uint8_t card = st.xflags                           ? moveCard(st, seat, m)
                 : m.kind == MoveKind::PickDiscard  ? st.discard[m.card]
                 : m.kind == MoveKind::SkipPending ? 0
                                                    : st.hands[seat][m.card];
  p.play = playOf(m, card);
  h.pendings.push_back(p);
}

InfoSet buildInfoSet(const GameState& st, const History& h, int me) {
  InfoSet info;
  info.me = me;
  const int n = st.n, a = st.age;
  const bool x = st.xflags != 0;
  const int T = x ? turnsPerAge(st) : TURNS_PER_AGE;
  info.keepPile = st.phase == Phase::Pending && st.pendingCount > 0 &&
                  (st.pendingQueue[0].kind == PendingKind::Halikarnassos ||
                   st.pendingQueue[0].kind == PendingKind::DiscardBuild) &&
                  st.pendingQueue[0].player == me;
  // Leaders: during the draft the Age I hands are face down, the seat's own too.
  const bool drafting = x && st.step == XStep::Draft;

  // Pile entries still there, by type, for checking that a face-down sale is
  // still in the pile (a Halikarnassos pick may have taken it out, face up).
  int pileCount[256] = {};
  for (int i = 0; i < st.discardCount; i++) pileCount[st.discard[i]]++;

  // This Age's reveals, by turn.
  const HistTurn* R[MAX_AGE_TURNS + 1] = {};
  int lastTurn = 0;
  for (const HistTurn& t : h.turns)
    if (t.age == a && t.turn >= 1 && t.turn <= T) {
      R[t.turn] = &t;
      lastTurn = std::max(lastTurn, int(t.turn));
    }
  // While selecting, the hands have moved on since the last reveal; in a
  // pending action they haven't yet.
  // (Expansions: a Coin-loss step comes between a reveal and the pass.)
  const bool passed = st.phase == Phase::Selecting && lastTurn >= 1 && !(x && st.step == XStep::CoinLoss);
  auto up = [&](int s) { return passLeft(a) ? rightOf(s, n) : leftOf(s, n); };

  // Inference needs the table at every turn of this Age so far.
  int snapsHere = 0;
  for (const GameState& g : h.snaps)
    if (g.age == a) snapsHere++;
  bool allTurns = true;
  for (int t = 1; t <= lastTurn; t++) allTurns = allTurns && R[t];
  AgeInference& A = info.age;
  // (After an Age's last reveal the leftovers are already sold, unrecorded:
  // nothing is left in the hands to infer.)
  // (Not with expansions: the Architect evidence and the hand walk are base-only.)
  A.on = !x && !info.keepPile && allTurns && snapsHere >= lastTurn &&
         !(st.phase == Phase::Pending && st.turn == TURNS_PER_AGE);
  if (A.on) {
    // Which of this Age's sales are still in the pile (a Halikarnassos pick can
    // take one out face up, and then it is known).
    bool inPile[TURNS_PER_AGE + 1][MAX_N] = {};
    int pileLeft[256];
    std::copy(pileCount, pileCount + 256, pileLeft);
    for (int t = 1; t <= lastTurn; t++)
      for (int i = 0; i < n; i++)
        if (R[t]->plays[i].kind == 2) inPile[t][i] = takeFrom(pileLeft, R[t]->plays[i].card);
    A.lastTurn = lastTurn;
    for (const GameState& g : h.snaps)
      if (g.age == a) A.snaps.push_back(g);
    for (int t = 1; t <= lastTurn; t++) A.turns.push_back(*R[t]);
    for (int i = 0; i < n; i++) A.architect[i] = h.architect[i] && i != me;
    A.guilds = a == 3;
    for (int k = 0; k < n; k++) {
      HandPath P;
      P.seat = uint8_t(k);
      int s = passed ? up(k) : k;
      for (int t = lastTurn; t >= 1; t--) {
        P.holder[t] = uint8_t(s);
        s = up(s);
      }
      // The hand's true content at the start of each turn (what its holder saw).
      std::vector<std::vector<uint8_t>> at(lastTurn + 2);
      at[lastTurn + 1].assign(st.hands[k], st.hands[k] + st.handCount[k]);
      for (int t = lastTurn; t >= 1; t--) {
        at[t] = at[t + 1];
        const HistPlay& p = R[t]->plays[P.holder[t]];
        if (p.kind != 3) at[t].push_back(p.card);
      }
      P.sightings.assign(lastTurn + 2, {});
      int first = 0;
      // What the seat saw, in the order it saw it (the snapshot of that turn).
      std::vector<const GameState*> snapAt(lastTurn + 1, nullptr);
      for (const GameState& g : h.snaps)
        if (g.age == a && g.turn >= 1 && g.turn <= lastTurn) snapAt[g.turn] = &g;
      for (int t = 1; t <= lastTurn; t++)
        if (P.holder[t] == me) {
          const GameState* g = snapAt[t];
          if (g && sameCards(std::vector<uint8_t>(g->hands[me], g->hands[me] + g->handCount[me]), at[t]))
            P.sightings[t].assign(g->hands[me], g->hands[me] + g->handCount[me]);
          else
            P.sightings[t] = at[t];
          if (!first) first = t;
        }
      if (k == me && (passed || lastTurn == 0)) {
        P.sightings[lastTurn + 1] = at[lastTurn + 1];
        if (!first) first = lastTurn + 1;
      }
      // Known when dealt: what the seat first saw, plus what left face up (or
      // by its own hand) before then. The face-down rest is drawn from the pool.
      if (first) P.known = at[first];
      for (int t = 1; t <= lastTurn && (!first || t < first); t++) {
        int holderT = P.holder[t];
        const HistPlay& p = R[t]->plays[holderT];
        if (p.kind == 3) continue;
        P.faceUp[t] = p.kind == 2 && !inPile[t][holderT];
        if (p.kind == 0 || holderT == me || P.faceUp[t]) {
          P.known.push_back(p.card);
        } else {
          A.pool.push_back(p.card);
          P.unknown++;
        }
      }
      if (!first) {
        for (uint8_t c : at[lastTurn + 1]) A.pool.push_back(c);
        P.unknown += int(at[lastTurn + 1].size());
      }
      for (int t = 1; t <= lastTurn; t++) {
        int ht = P.holder[t];
        const HistPlay& p = R[t]->plays[ht];
        if (p.kind == 2 && !inPile[t][ht]) P.faceUp[t] = true;
        if (p.kind == 2 && ht != me && inPile[t][ht]) A.pileTrue.push_back(p.card);
      }
      A.paths.push_back(std::move(P));
    }
    // Hands with nothing unknown first (they're worked out exactly), then the
    // ones whose holders' picks constrain them most.
    auto checks = [&](const HandPath& P) {
      int c = 0;
      for (int t = 1; t <= lastTurn; t++) c += A.architect[P.holder[t]];
      return c;
    };
    std::stable_sort(A.paths.begin(), A.paths.end(), [&](const HandPath& x, const HandPath& y) {
      if ((x.unknown == 0) != (y.unknown == 0)) return x.unknown == 0;
      return checks(x) > checks(y);
    });
    std::sort(A.pool.begin(), A.pool.end());
    std::sort(A.pileTrue.begin(), A.pileTrue.end());
  }

  InfoGroup unseen;
  unseen.guilds = a == 3 && !x;
  unseen.subst = x;
  if (drafting)
    for (int i = 0; i < st.handCount[me]; i++) {
      unseen.cards.push_back(st.hands[me][i]);
      unseen.hand.push_back({uint8_t(me), uint8_t(i)});
    }
  for (int k = 0; k < n && !A.on; k++) {
    // Who held the hand now at seat k on each turn of this Age.
    int holder[MAX_AGE_TURNS + 1] = {};
    int s = passed ? up(k) : k;
    for (int t = lastTurn; t >= 1; t--) {
      holder[t] = s;
      s = up(s);
    }
    // The last turn `me` held it (past the last reveal: it's mine now).
    int seenAt = 0;
    if (k == me && (passed || lastTurn == 0)) {
      seenAt = lastTurn + 1;
    } else {
      for (int t = lastTurn; t >= 1; t--)
        if (holder[t] == me) {
          seenAt = t;
          break;
        }
    }
    InfoGroup seen;
    for (int t = 1; t <= lastTurn; t++) {
      if (!R[t]) continue;
      int seat = holder[t];
      const HistPlay& p = R[t]->plays[seat];
      if (seat == me || p.kind == 0 || p.kind == 3) continue;  // mine, or face up
      InfoGroup& g = (seenAt >= 1 && t > seenAt) ? seen : unseen;
      if (p.kind == 2) {
        if (info.keepPile || !takeFrom(pileCount, p.card)) continue;  // seen in the pile / gone
        g.pileTrue.push_back(p.card);
      }
      g.cards.push_back(p.card);
    }
    if (k != me) {
      InfoGroup& g = seenAt >= 1 && !drafting ? seen : unseen;
      for (int i = 0; i < st.handCount[k]; i++) {
        g.cards.push_back(st.hands[k][i]);
        g.hand.push_back({uint8_t(k), uint8_t(i)});
      }
    }
    if (!seen.cards.empty()) info.groups.push_back(seen);
  }
  // Expansions: this Age's face-down plays made in a pending step (a seventh card,
  // a Recruitment extra) — from a hand the seat may never have held — pooled too.
  for (const HistPending& p : h.pendings) {
    if (!x || p.age != a || p.seat == me || p.play.leader || (p.play.kind != 1 && p.play.kind != 2)) continue;
    if (p.play.kind == 2) {
      if (info.keepPile || !takeFrom(pileCount, p.play.card)) continue;
      unseen.pileTrue.push_back(p.play.card);
    }
    unseen.cards.push_back(p.play.card);
  }
  // Expansions: this Age's pile entries still unexplained — a hand's last card
  // discarded at the Age's end (an expansion pending step can still follow it) —
  // pooled with the unseen cards (coarse but sound: the seat may have seen it).
  if (x && !info.keepPile) {
    int left[256] = {};
    for (int i = 0; i < st.discardCount; i++)
      if (cardType(st.discard[i]).age == a) left[st.discard[i]]++;
    for (const InfoGroup& g : info.groups)
      for (uint8_t c : g.pileTrue) left[c] = std::max(0, left[c] - 1);
    for (uint8_t c : unseen.pileTrue) left[c] = std::max(0, left[c] - 1);
    for (const HistTurn& t : h.turns)
      if (t.age == a && t.plays[me].kind == 2 && !t.plays[me].leader) left[t.plays[me].card] = std::max(0, left[t.plays[me].card] - 1);
    for (const HistPending& p : h.pendings)
      if (p.age == a && p.seat == me && p.play.kind == 2 && !p.play.leader)
        left[p.play.card] = std::max(0, left[p.play.card] - 1);
    for (int c = 0; c < 256; c++)
      for (int k = 0; k < left[c]; k++) {
        unseen.pileTrue.push_back(uint8_t(c));
        unseen.cards.push_back(uint8_t(c));
      }
  }
  if (!unseen.cards.empty()) info.groups.push_back(unseen);

  // Earlier Ages: every face-down card the others made is pooled, the pile's
  // share redealt among those pile entries, the rest buried.
  if (!info.keepPile) {
    for (int b = 1; b < a; b++) {
      InfoGroup past;
      past.subst = x;
      int mine[256] = {};
      for (const HistTurn& t : h.turns)
        if (t.age == b && t.plays[me].kind == 2 && !t.plays[me].leader) mine[t.plays[me].card]++;
      for (const HistPending& p : h.pendings)
        if (p.age == b && p.seat == me && p.play.kind == 2 && !p.play.leader) mine[p.play.card]++;
      for (int i = 0; i < st.discardCount; i++) {
        uint8_t c = st.discard[i];
        if (cardType(c).age != b) continue;
        if (mine[c] > 0) {
          mine[c]--;
          continue;
        }
        past.cards.push_back(c);
        past.pileTrue.push_back(c);
      }
      for (const HistTurn& t : h.turns)
        if (t.age == b)
          for (int s = 0; s < n; s++)
            if (s != me && t.plays[s].kind == 1 && !t.plays[s].leader) past.cards.push_back(t.plays[s].card);
      for (const HistPending& p : h.pendings)
        if (p.age == b && p.seat != me && p.play.kind == 1 && !p.play.leader) past.cards.push_back(p.play.card);
      if (!past.cards.empty()) info.groups.push_back(past);
    }
  }

  // Guilds this seat hasn't seen: its hand, the hands it has held, every board,
  // its own plays (and the pile, if it's looking through it).
  bool seenGuild[256] = {};
  auto see = [&](uint8_t c) {
    if (cardType(c).isGuild()) seenGuild[c] = true;
  };
  for (int i = 0; i < st.handCount[me]; i++) see(st.hands[me][i]);
  for (const InfoGroup& g : info.groups)
    if (!g.guilds)
      for (uint8_t c : g.cards) see(c);  // hands it has held (earlier Ages hold no guilds)
  for (const HandPath& P : A.paths)
    for (uint8_t c : P.known) see(c);
  for (int p = 0; p < n; p++)
    for (int t = 0; t < st.players[p].numTableau; t++) see(st.players[p].tableau[t]);
  for (const HistTurn& t : h.turns)
    if (t.plays[me].kind != 3) see(t.plays[me].card);
  for (const HistPending& p : h.pendings)
    if (p.seat == me && p.play.kind != 3) see(p.play.card);
  if (info.keepPile)
    for (int i = 0; i < st.discardCount; i++) see(st.discard[i]);
  for (int c = 0; c < NUM_CARD_TYPES; c++)
    if (cardType(c).isGuild() && !seenGuild[c]) info.guildCandidates.push_back(uint8_t(c));
  // Canonical order: two truths the seat can't tell apart give the same worlds.
  for (InfoGroup& g : info.groups) {
    std::sort(g.cards.begin(), g.cards.end());
    std::sort(g.pileTrue.begin(), g.pileTrue.end());
  }
  if (x) buildXKnowledge(info, st, h, me);
  return info;
}

// Play a hand's path through this Age from its dealt cards `content`. Strict:
// every Architect holder must pick exactly what was seen (kind, and the card
// when face up) and every sighting must match; false otherwise. Relaxed: a
// mismatch just takes what was seen (or a random card when face down).
// Cards of `content` that may leave face down at turn t: none the seat sees in
// this hand later (in a sighting, or played face up / by the seat before one).
std::vector<uint8_t> freeAt(const AgeInference& A, int me, const HandPath& P, int t,
                            const std::vector<uint8_t>& content) {
  std::vector<uint8_t> free = content;
  for (int u = t + 1; u <= A.lastTurn + 1; u++) {
    if (!P.sightings[u].empty()) {
      for (uint8_t c : P.sightings[u]) removeCard(free, c);
      break;
    }
    if (u > A.lastTurn) break;
    int hu = P.holder[u];
    const HistPlay& later = A.turns[u - 1].plays[hu];
    if (later.kind == 0 || (hu == me && later.kind != 3) || P.faceUp[u]) removeCard(free, later.card);
  }
  return free;
}

bool walkPath(const AgeInference& A, int me, const HandPath& P, std::vector<uint8_t>& content,
              std::vector<uint8_t>& sales, bool strict, Rng& rng) {
  for (int t = 1; t <= A.lastTurn; t++) {
    if (!P.sightings[t].empty()) {
      if (strict && !sameCards(content, P.sightings[t])) return false;
      content = P.sightings[t];  // the true order, too
    }
    int s = P.holder[t];
    const HistPlay& obs = A.turns[t - 1].plays[s];
    if (obs.kind == 3 || content.empty()) continue;
    if (s != me && A.architect[s] && !P.faceUp[t]) {
      // Architect's pick: the best-valued move (exact ties broken by hand order,
      // which the history doesn't keep — so any tied card counts).
      GameState g = A.snaps[t - 1];
      g.handCount[s] = uint8_t(content.size());
      for (size_t i = 0; i < content.size(); i++) g.hands[s][i] = content[i];
      MoveBuffer legal;
      static thread_local double values[MAX_MOVES];
      int bi = architectRank(g, s, legal, values);
      std::vector<uint8_t> free = obs.kind == 0 ? content : freeAt(A, me, P, t, content);
      auto isFree = [&](uint8_t c) { return std::find(free.begin(), free.end(), c) != free.end(); };
      if (bi >= 0) {  // its own pick, when it fits what was seen
        const Move& m = legal.moves[bi];
        uint8_t c = content[m.card];
        if (kindOf(m) == obs.kind && (obs.kind != 0 || c == obs.card) && isFree(c)) {
          removeCard(content, c);
          if (obs.kind == 2) sales.push_back(c);
          continue;
        }
      }
      double best = bi >= 0 ? values[bi] : 0;
      double eps = 1e-9 * std::max(1.0, std::abs(best));
      uint8_t tied[MAX_HAND];
      int nt = 0;
      for (int i = 0; i < legal.count; i++) {
        const Move& m = legal.moves[i];
        if (legal.count > 1 && values[i] < best - eps) continue;
        if (kindOf(m) != obs.kind) continue;
        uint8_t c = content[m.card];
        if (obs.kind == 0 && c != obs.card) continue;
        if (!isFree(c)) continue;
        bool dup = false;
        for (int j = 0; j < nt; j++) dup |= tied[j] == c;
        if (!dup && nt < MAX_HAND) tied[nt++] = c;
      }
      if (nt > 0) {
        uint8_t c = tied[nt == 1 ? 0 : rng.below(nt)];
        removeCard(content, c);
        if (obs.kind == 2) sales.push_back(c);
        continue;
      }
      if (strict) return false;
    }
    // Mine, a seat not read as Architect, or relaxed: what was seen.
    if ((obs.kind == 0 || s == me || P.faceUp[t]) && removeCard(content, obs.card)) {
      continue;
    } else if (obs.kind == 0 || s == me || P.faceUp[t]) {
      if (strict) return false;
      content.erase(content.begin() + rng.below(int(content.size())));  // keep the count right
    } else {
      // Face down, card unknown: any card that isn't seen in this hand later.
      std::vector<uint8_t> free = freeAt(A, me, P, t, content);
      const std::vector<uint8_t>& from = free.empty() ? content : free;
      uint8_t c = from[rng.below(int(from.size()))];
      removeCard(content, c);
      if (obs.kind == 2) sales.push_back(c);
    }
  }
  const std::vector<uint8_t>& now = P.sightings[A.lastTurn + 1];
  if (!now.empty()) {
    if (strict && !sameCards(content, now)) return false;
    content = now;
  }
  return true;
}

thread_local InferStats inferStats;

GameState sampleWorld(const GameState& st, const InfoSet& info, Rng& rng) {
  SW_PROF(Sample);
  GameState d = st;
  if (info.age.on) {
    const AgeInference& A = info.age;
    // Hands are dealt one after another from the pool, so an early hand can take
    // a card a later one needs: deal the whole Age again (up to `restarts`
    // times) and keep the deal where the fewest hands had to be relaxed.
    // Deal each hand's unseen cards from the pool (a few tries each), then
    // repair: a hand whose holders' picks still don't fit swaps one of its
    // unseen cards with the pool or with another hand's unseen card, keeping
    // the swap unless it breaks a hand that fitted.
    const size_t H = A.paths.size();
    std::vector<uint8_t> pool = A.pool;
    if (A.guilds) {
      std::vector<uint8_t> cand = info.guildCandidates;
      shuffle(cand.data(), int(cand.size()), rng);
      int j = 0;
      for (uint8_t& c : pool)
        if (cardType(c).isGuild() && j < int(cand.size())) c = cand[j++];
    }
    shuffle(pool.data(), int(pool.size()), rng);
    std::vector<std::vector<uint8_t>> drawn(H);
    std::vector<char> fits(H, 1);
    std::vector<uint8_t> content, scratch;
    auto check = [&](size_t pi) {
      content = A.paths[pi].known;
      content.insert(content.end(), drawn[pi].begin(), drawn[pi].end());
      scratch.clear();
      return walkPath(A, info.me, A.paths[pi], content, scratch, true, rng);
    };
    for (size_t pi = 0; pi < H; pi++) {
      const HandPath& P = A.paths[pi];
      int u = std::min(P.unknown, int(pool.size()));
      bool ok = false;
      for (int t = 0; t < (u > 0 ? A.tries : 1) && !ok; t++) {
        for (int i = 0; i < u; i++) std::swap(pool[i], pool[i + rng.below(int(pool.size()) - i)]);
        drawn[pi].assign(pool.begin(), pool.begin() + u);
        ok = check(pi);
      }
      fits[pi] = ok;
      pool.erase(pool.begin(), pool.begin() + u);
    }
    std::vector<size_t> withUnseen;
    for (size_t pi = 0; pi < H; pi++)
      if (!drawn[pi].empty()) withUnseen.push_back(pi);
    for (int step = 0; step < A.repairs; step++) {
      std::vector<size_t> bad;
      for (size_t pi : withUnseen)
        if (!fits[pi]) bad.push_back(pi);
      if (bad.empty()) break;
      size_t R = bad[rng.below(int(bad.size()))];
      int i = rng.below(int(drawn[R].size()));
      int poolOrOther = int(pool.size()) + int(withUnseen.size());
      int k = rng.below(poolOrOther);
      if (k < int(pool.size())) {
        std::swap(drawn[R][i], pool[k]);
        fits[R] = check(R);
        continue;
      }
      size_t Q = withUnseen[k - pool.size()];
      if (Q == R) continue;
      int j = rng.below(int(drawn[Q].size()));
      std::swap(drawn[R][i], drawn[Q][j]);
      bool qFit = check(Q);
      if (fits[Q] && !qFit) {
        std::swap(drawn[R][i], drawn[Q][j]);  // would break a hand that fitted
        continue;
      }
      fits[Q] = qFit;
      fits[R] = check(R);
    }
    // Metropolis over unseen slots (AgeInference::mcmc). Slots: every hand's
    // drawn cards, then the pool. Two distinct slots uniformly; a swap of equal
    // cards or of two pool cards changes nothing (still a step: symmetry).
    if (A.mcmc > 0 && !withUnseen.empty()) {
      bool allFit = true;
      for (size_t pi : withUnseen) allFit &= fits[pi] != 0;
      if (allFit) {
        std::vector<std::pair<int, int>> slots;  // (hand index or -1 for the pool, position)
        for (size_t pi : withUnseen)
          for (int i = 0; i < int(drawn[pi].size()); i++) slots.push_back({int(pi), i});
        for (int i = 0; i < int(pool.size()); i++) slots.push_back({-1, i});
        const int S = int(slots.size());
        auto at = [&](const std::pair<int, int>& sl) -> uint8_t& {
          return sl.first < 0 ? pool[sl.second] : drawn[sl.first][sl.second];
        };
        for (int step = 0; step < A.mcmc && S >= 2; step++) {
          int x = rng.below(S), y = rng.below(S - 1);
          if (y >= x) y++;
          const auto &a = slots[x], &b = slots[y];
          if (at(a) == at(b) || (a.first < 0 && b.first < 0) || a.first == b.first) continue;
          inferStats.mcmcTried++;
          std::swap(at(a), at(b));
          bool ok = (a.first < 0 || check(size_t(a.first))) && (b.first < 0 || check(size_t(b.first)));
          if (!ok) std::swap(at(a), at(b));
          else inferStats.mcmcMoved++;
        }
      }
    }
    std::vector<uint8_t> sales;
    for (size_t pi = 0; pi < H; pi++) {
      const HandPath& P = A.paths[pi];
      content = P.known;
      content.insert(content.end(), drawn[pi].begin(), drawn[pi].end());
      scratch.clear();
      if (!walkPath(A, info.me, P, content, scratch, true, rng)) {
        content = P.known;
        content.insert(content.end(), drawn[pi].begin(), drawn[pi].end());
        scratch.clear();
        walkPath(A, info.me, P, content, scratch, false, rng);
      }
      if (P.unknown > 0) (fits[pi] ? inferStats.strict : inferStats.relaxed)++;
      sales.insert(sales.end(), scratch.begin(), scratch.end());
      if (P.seat == info.me) continue;
      d.handCount[P.seat] = uint8_t(std::min<size_t>(content.size(), MAX_HAND));
      for (int c = 0; c < d.handCount[P.seat]; c++) d.hands[P.seat][c] = content[c];
    }
    // This Age's face-down sales: out by value, the worked-out ones in.
    for (uint8_t c : A.pileTrue)
      for (int i = d.discardCount - 1; i >= 0; i--)
        if (d.discard[i] == c) {
          for (int k = i; k + 1 < d.discardCount; k++) d.discard[k] = d.discard[k + 1];
          d.discardCount--;
          break;
        }
    for (size_t i = 0; i < sales.size() && i < A.pileTrue.size(); i++) d.discard[d.discardCount++] = sales[i];
  }
  // Take every group's face-down sales out of the pile (by value).
  for (const InfoGroup& g : info.groups)
    for (uint8_t c : g.pileTrue)
      for (int i = d.discardCount - 1; i >= 0; i--)
        if (d.discard[i] == c) {
          for (int k = i; k + 1 < d.discardCount; k++) d.discard[k] = d.discard[k + 1];
          d.discardCount--;
          break;
        }
  std::vector<uint8_t> cards, pool;
  std::vector<uint8_t*> substSlots;  // expansions: places dealt a card of a random kind
  for (const InfoGroup& g : info.groups) {
    cards = g.cards;
    if (g.subst && info.x.on) {
      markKinds(cards, info.x);
      std::sort(cards.begin(), cards.end());
    }
    if (g.guilds) {
      int m = 0;
      for (uint8_t c : cards)
        if (cardType(c).isGuild()) m++;
      if (m > 0 && int(info.guildCandidates.size()) >= m) {
        pool = info.guildCandidates;
        shuffle(pool.data(), int(pool.size()), rng);
        int j = 0;
        for (uint8_t& c : cards)
          if (cardType(c).isGuild()) c = pool[j++];
      }
    }
    shuffle(cards.data(), int(cards.size()), rng);
    size_t idx = 0;
    for (const HandSlot& s : g.hand) {
      d.hands[s.seat][s.idx] = cards[idx++];
      if (g.subst) substSlots.push_back(&d.hands[s.seat][s.idx]);
    }
    for (size_t k = 0; k < g.pileTrue.size(); k++) {
      if (g.subst) substSlots.push_back(&d.discard[d.discardCount]);
      d.discard[d.discardCount++] = cards[idx++];
    }
    // the rest are buried under wonders
  }
  if (info.x.on) {
    // Expansions: the hidden cards of a random kind (guilds, each Age's Black and
    // Armada draw) redrawn, the later Ages' decks with them; the pile sorted, the
    // decks shuffled; then the Leaders, the Islands and the mid-game RNG.
    auto redraw = [&](uint8_t* deck, int count) {
      std::vector<uint8_t> v(deck, deck + count);
      markKinds(v, info.x);
      std::sort(v.begin(), v.end());
      shuffle(v.data(), count, rng);
      for (int i = 0; i < count; i++) {
        deck[i] = v[i];
        substSlots.push_back(&deck[i]);
      }
    };
    if (st.age < 2) redraw(d.deck2, d.deck2Count);
    if (st.age < 3) redraw(d.deck3, d.deck3Count);
    fillKinds(substSlots, st, info.x, rng);
    if (!info.keepPile) std::sort(d.discard, d.discard + d.discardCount);
    sampleXWorld(d, st, info, rng);
    return d;
  }
  // The pile's order would tell which entries were redealt: sort it.
  if (!info.keepPile) std::sort(d.discard, d.discard + d.discardCount);
  // Later Ages' decks: redrawn (Age III's guild draw too).
  if (st.age < 2) {
    std::sort(d.deck2, d.deck2 + d.deck2Count);
    shuffle(d.deck2, d.deck2Count, rng);
  }
  if (st.age < 3) {
    std::vector<uint8_t> guilds;
    for (int c = 0; c < NUM_CARD_TYPES; c++)
      if (cardType(c).isGuild()) guilds.push_back(uint8_t(c));
    shuffle(guilds.data(), int(guilds.size()), rng);
    int j = 0;
    for (int i = 0; i < d.deck3Count; i++)
      if (cardType(d.deck3[i]).isGuild()) d.deck3[i] = guilds[j++];
    std::sort(d.deck3, d.deck3 + d.deck3Count);
    shuffle(d.deck3, d.deck3Count, rng);
  }
  return d;
}

std::vector<PickObs> observedPicks(const History& h, int me, int n) {
  std::vector<PickObs> out;
  for (int age = 1; age <= 3; age++) {
    const HistTurn* R[TURNS_PER_AGE + 1] = {};
    const GameState* S[TURNS_PER_AGE + 1] = {};
    for (const HistTurn& t : h.turns)
      if (t.age == age && t.turn >= 1 && t.turn <= TURNS_PER_AGE) R[t.turn] = &t;
    for (const GameState& g : h.snaps)
      if (g.age == age && g.turn >= 1 && g.turn <= TURNS_PER_AGE) S[g.turn] = &g;
    auto up = [&](int s) { return passLeft(age) ? rightOf(s, n) : leftOf(s, n); };
    for (int t = 2; t <= TURNS_PER_AGE; t++) {
      if (!R[t] || !S[t]) continue;
      for (int s = 0; s < n; s++) {
        if (s == me || R[t]->plays[s].kind == 3) continue;
        // Walk the hand back: who held it 1, 2, … turns before t.
        int holder = s;
        bool known = false;
        for (int k = 1; k < t && !known; k++) {
          holder = up(holder);
          if (holder == me) {
            known = true;
            break;
          }
          const HistTurn* earlier = R[t - k];
          if (!earlier || earlier->plays[holder].kind != 0) break;  // a card left face down
        }
        if (known) out.push_back({s, S[t], R[t]->plays[s]});
      }
    }
  }
  return out;
}

}  // namespace sw
