// The `sw7 move` wire format (see packages/core/src/games/7-wonders/ai/cpp-bridge.ts).
#include "sw/wire.hpp"

#include <istream>

#include "sw/cards.hpp"
#include "sw/edifice.hpp"
#include "sw/wonders.hpp"

namespace sw {

// The move's engine-neutral canonical tuple [code, cardType, left, right, part].
void canonOf(const Move& m, const GameState& st, int seat, int out[5]) {
  int off = m.seventh ? 10 : 0;
  int card = m.kind == MoveKind::PickDiscard  ? st.discard[m.card]
             : m.kind == MoveKind::SkipPending ? 0
                                                : st.hands[seat][m.card];
  out[0] = out[1] = out[2] = out[3] = out[4] = 0;
  switch (m.kind) {
    case MoveKind::Discard: out[0] = 0 + off, out[1] = card; break;
    case MoveKind::PlayCard:
      out[1] = card;
      if (m.pay == PayKind::Resources) out[0] = 1 + off, out[2] = m.payLeft, out[3] = m.payRight;
      else if (m.pay == PayKind::Chain) out[0] = 2 + off;
      else out[0] = 3 + off;
      break;
    case MoveKind::BuildWonder:
      out[0] = 4 + off, out[1] = card, out[2] = m.payLeft, out[3] = m.payRight, out[4] = m.participate;
      break;
    case MoveKind::PickDiscard: out[0] = 5, out[1] = card; break;
    case MoveKind::SkipPending: out[0] = 6; break;
  }
}

// Parse the integer position; counts/ids are clamped so a malformed payload
// yields a harmless state (matchCanon then misses -> the server plays
// Architect instead) rather than a buffer overflow. Returns false on stream failure.
bool readPosition(std::istream& in, GameState& st, int& seat) {
  auto count = [&](int cap) {
    int n;
    in >> n;
    return n < 0 ? 0 : (n > cap ? cap : n);
  };
  auto cardId = [&] {
    int id;
    in >> id;
    return uint8_t(id < 0 || id >= NUM_CARD_TYPES ? 0 : id);
  };
  int n, age, turn, phase, edifice;
  in >> seat >> n >> age >> turn >> phase >> edifice;
  st.n = uint8_t(n < MIN_N || n > MAX_N ? MIN_N : n);
  if (seat < 0 || seat >= st.n) seat = 0;
  st.age = uint8_t(age < 1 || age > 3 ? 1 : age);
  st.turn = uint8_t(turn < 1 || turn > 7 ? 1 : turn);
  st.phase = phase == 1 ? Phase::Pending : Phase::Selecting;
  for (int p = 0; p < st.n; p++) {
    PlayerState& pl = st.players[p];
    int w, side, stages, coins;
    in >> w >> side >> stages >> coins;
    pl.wonderId = uint8_t(w < 0 || w >= NUM_WONDERS ? 0 : w);
    pl.side = uint8_t(side ? 1 : 0);
    const int maxStages = wonderSide(pl.wonderId, pl.side).numStages;
    pl.stagesBuilt = uint8_t(stages < 0 || stages > maxStages ? 0 : stages);
    pl.coins = int16_t(coins);
    int k = count(MAX_TABLEAU);
    pl.numTableau = uint8_t(k);
    for (int i = 0; i < k; i++) {
      pl.tableau[i] = cardId();
      setName(pl, cardType(pl.tableau[i]).nameId);
    }
    k = count(MAX_TOKENS);
    pl.numTokens = uint8_t(k);
    for (int i = 0; i < k; i++) {
      int t;
      in >> t;
      pl.militaryTokens[i] = int8_t(t);
    }
    int bs;
    in >> bs;
    pl.bonusShields = uint8_t(bs < 0 ? 0 : bs);
    k = count(MAX_ED_TOKENS);
    pl.numVictory = uint8_t(k);
    for (int i = 0; i < k; i++) {
      int v;
      in >> v;
      pl.victoryTokens[i] = int8_t(v);
    }
    k = count(MAX_ED_TOKENS);
    pl.numDebt = uint8_t(k);
    for (int i = 0; i < k; i++) {
      int v;
      in >> v;
      pl.debtTokens[i] = int8_t(v);
    }
    k = count(MAX_BONUS_PROD);
    pl.numBonusProd = uint8_t(k);
    for (int i = 0; i < k; i++) {
      int mmask;
      in >> mmask;
      pl.bonusProd[i] = uint8_t(mmask & 0x7F);
    }
    k = count(MAX_HAND);
    st.handCount[p] = uint8_t(k);
    for (int i = 0; i < k; i++) st.hands[p][i] = cardId();
  }
  int dc = count(MAX_DISCARD);
  st.discardCount = uint16_t(dc);
  for (int i = 0; i < dc; i++) st.discard[i] = cardId();
  int ec = count(3);
  st.edificeCount = uint8_t(ec);
  for (int e = 0; e < ec; e++) {
    EdSlot& s = st.edifices[e];
    int a, idx, pt, pl2, status, np;
    in >> a >> idx >> pt >> pl2 >> status;
    np = count(st.n);
    s.age = uint8_t(a < 1 || a > 3 ? 1 : a);
    s.edificeId = uint8_t(idx < 0 || idx >= NUM_EDIFICES ? 0 : idx);
    s.pawnsTotal = uint8_t(pt);
    s.pawnsLeft = uint8_t(pl2);
    s.status = EdStatus(status < 0 || status > 2 ? 0 : status);
    s.numParticipants = uint8_t(np);
    for (int i = 0; i < np; i++) {
      int part;
      in >> part;
      s.participants[i] = uint8_t(part < 0 || part >= st.n ? 0 : part);
    }
  }
  int pc = count(2 * st.n);
  st.pendingCount = uint8_t(pc);
  for (int i = 0; i < pc; i++) {
    int kind, player;
    in >> kind >> player;
    st.pendingQueue[i] = {kind == 1 ? PendingKind::Halikarnassos : PendingKind::BabylonSeventh,
                          uint8_t(player < 0 || player >= st.n ? 0 : player)};
  }
  int d2 = count(MAX_DECK);
  st.deck2Count = uint8_t(d2);
  for (int i = 0; i < d2; i++) st.deck2[i] = cardId();
  int d3 = count(MAX_DECK);
  st.deck3Count = uint8_t(d3);
  for (int i = 0; i < d3; i++) st.deck3[i] = cardId();
  (void)edifice;
  return !in.fail();
}

// The game so far, after the position: reveals then pending plays (see
// ai/cpp-bridge.ts serializeHistory). Malformed input just shortens it.
bool readHistory(std::istream& in, const GameState& st, History& h) {
  auto clampKind = [](int k) { return uint8_t(k < 0 || k > 3 ? 3 : k); };
  auto clampCard = [](int c) { return uint8_t(c < 0 || c >= NUM_CARD_TYPES ? 0 : c); };
  int turns = 0;
  if (!(in >> turns)) return false;
  for (int t = 0; t < turns && t < 3 * TURNS_PER_AGE; t++) {
    HistTurn ht;
    int age, turn;
    in >> age >> turn;
    ht.age = uint8_t(age < 1 || age > 3 ? 1 : age);
    ht.turn = uint8_t(turn < 1 || turn > TURNS_PER_AGE ? 1 : turn);
    for (int i = 0; i < st.n; i++) {
      int k, c;
      in >> k >> c;
      ht.plays[i].kind = clampKind(k);
      ht.plays[i].card = clampCard(c);
    }
    h.turns.push_back(ht);
  }
  int pend = 0;
  in >> pend;
  for (int p = 0; p < pend && p < 64; p++) {
    HistPending hp;
    int age, seat, halik, k, c;
    in >> age >> seat >> halik >> k >> c;
    hp.age = uint8_t(age < 1 || age > 3 ? 1 : age);
    hp.seat = uint8_t(seat < 0 || seat >= st.n ? 0 : seat);
    hp.halikarnassos = halik == 1;
    hp.play.kind = clampKind(k);
    hp.play.card = clampCard(c);
    h.pendings.push_back(hp);
  }
  return !in.fail();
}

// After the history: which seats play as Architect (one flag each), then the
// table at the start of every turn so far. Missing = none (no inference).
void readModels(std::istream& in, const GameState& st, History& h) {
  for (int i = 0; i < st.n; i++) {
    int f = 0;
    if (!(in >> f)) {
      for (int j = 0; j < MAX_N; j++) h.architect[j] = false;
      return;
    }
    h.architect[i] = f == 1;
  }
  int snaps = 0;
  if (!(in >> snaps)) return;
  for (int k = 0; k < snaps && k < 3 * TURNS_PER_AGE; k++) {
    GameState g;
    int seat = 0;
    if (!readPosition(in, g, seat) || g.n != st.n) {
      h.snaps.clear();
      return;
    }
    h.snaps.push_back(g);
  }
}

}  // namespace sw
