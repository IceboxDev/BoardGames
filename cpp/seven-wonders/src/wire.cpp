// The `sw7 move` wire format (see packages/core/src/games/7-wonders/ai/cpp-bridge.ts).
#include "sw/wire.hpp"

#include <algorithm>
#include <istream>
#include <vector>

#include "sw/cards.hpp"
#include "sw/edifice.hpp"
#include "sw/wonders.hpp"
#include "sw/xdata.hpp"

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
    default: out[0] = -1; break;  // expansion moves: canonX
  }
}

// The expansion-aware tuple [code, card, left, right, farLeft, farRight, bank, x1, x2, x3]
// (scripts/dump-7wonders-parity.ts canonX). A Leader card is 200 + its LEADERS id.
void canonX(const Move& m, const GameState& st, int seat, int out[10]) {
  for (int k = 0; k < 10; k++) out[k] = 0;
  const int off = m.seventh ? 10 : 0;
  auto handCard = [&] { return m.leaderCard ? 200 + m.card : int(st.hands[seat][m.card]); };
  auto pay = [&] {
    out[2] = m.payLeft, out[3] = m.payRight, out[4] = m.farLeft, out[5] = m.farRight, out[6] = m.bank;
  };
  switch (m.kind) {
    case MoveKind::Discard:
      out[0] = 0 + off, out[1] = handCard(), out[7] = m.sellYellow;
      break;
    case MoveKind::PlayCard:
      out[1] = handCard();
      out[0] = (m.pay == PayKind::Resources ? 1 : m.pay == PayKind::Chain ? 2 : 3) + off;
      if (m.pay == PayKind::Resources) pay();
      out[7] = m.fleet, out[8] = m.via;
      break;
    case MoveKind::BuildWonder:
      out[0] = 4 + off, out[1] = handCard();
      pay();
      out[7] = m.fleet, out[8] = m.participate, out[9] = m.stage;
      break;
    case MoveKind::PickDiscard: out[0] = 5, out[1] = st.discard[m.card]; break;
    case MoveKind::SkipPending: out[0] = 6; break;
    case MoveKind::DraftLeader: out[0] = 20, out[1] = 200 + m.arg; break;
    case MoveKind::Recruit: out[0] = 21, out[1] = 200 + m.arg; break;
    case MoveKind::PayLoss: out[0] = 22, out[7] = m.arg; break;
    case MoveKind::ChooseFleet: out[0] = 23, out[7] = m.arg; break;
    case MoveKind::ChooseFleets: out[0] = 24, out[7] = m.arg; break;
    case MoveKind::PickIsland: out[0] = 25, out[1] = m.arg; break;
    case MoveKind::GiveVictory: out[0] = 26, out[7] = m.arg; break;
    case MoveKind::Entomb: out[0] = 27, out[1] = 200 + m.arg; break;
  }
}

namespace {
int pendingCode(PendingKind k) {
  switch (k) {
    case PendingKind::BabylonSeventh: return 0;
    case PendingKind::Halikarnassos: return 1;
    case PendingKind::DiscardBuild: return 2;
    case PendingKind::AdvanceFleet: return 3;
    case PendingKind::AdvanceFleets: return 4;
    case PendingKind::Island: return 5;
    case PendingKind::Telesilla: return 6;
    case PendingKind::Entomb: return 7;
    case PendingKind::RecruitExtra: return 8;
  }
  return 0;
}
}  // namespace

// The position as cpp-bridge.ts positionInts writes it (a parity hash and a round-trip check).
void writePosition(const GameState& st, int seat, std::vector<int>& out) {
  const bool x = st.xflags != 0;
  out.push_back(seat);
  out.push_back(st.n);
  out.push_back(st.age);
  out.push_back(st.turn);
  int phase = st.phase == Phase::Pending ? 1 : 0;
  if (x) phase = st.phase == Phase::Selecting ? 0 : st.phase == Phase::Pending ? 1 : st.phase == Phase::Revealing ? 2 : 3;
  out.push_back(phase);
  out.push_back((st.edificeCount ? 1 : 0) | (st.xflags << 1));
  for (int p = 0; p < st.n; p++) {
    const PlayerState& pl = st.players[p];
    out.push_back(pl.wonderId);
    out.push_back(pl.side);
    out.push_back(pl.stagesBuilt);
    out.push_back(pl.coins);
    out.push_back(pl.numTableau);
    for (int i = 0; i < pl.numTableau; i++) out.push_back(pl.tableau[i]);
    out.push_back(pl.numTokens);
    for (int i = 0; i < pl.numTokens; i++) out.push_back(pl.militaryTokens[i]);
    out.push_back(pl.bonusShields);
    out.push_back(pl.numVictory);
    for (int i = 0; i < pl.numVictory; i++) out.push_back(pl.victoryTokens[i]);
    out.push_back(pl.numDebt);
    for (int i = 0; i < pl.numDebt; i++) out.push_back(pl.debtTokens[i]);
    out.push_back(pl.numBonusProd);
    for (int i = 0; i < pl.numBonusProd; i++) out.push_back(pl.bonusProd[i]);
    out.push_back(st.handCount[p]);
    for (int i = 0; i < st.handCount[p]; i++) out.push_back(st.hands[p][i]);
  }
  out.push_back(st.discardCount);
  for (int i = 0; i < st.discardCount; i++) out.push_back(st.discard[i]);
  out.push_back(st.edificeCount);
  for (int e = 0; e < st.edificeCount; e++) {
    const EdSlot& s = st.edifices[e];
    out.push_back(s.age);
    out.push_back(s.edificeId);
    out.push_back(s.pawnsTotal);
    out.push_back(s.pawnsLeft);
    out.push_back(int(s.status));
    out.push_back(s.numParticipants);
    for (int i = 0; i < s.numParticipants; i++) out.push_back(s.participants[i]);
  }
  out.push_back(st.pendingCount);
  for (int i = 0; i < st.pendingCount; i++) {
    out.push_back(st.pendingQueue[i].kind == PendingKind::Halikarnassos ? 1 : 0);
    out.push_back(st.pendingQueue[i].player);
  }
  const int d2 = st.age < 2 ? st.deck2Count : 0, d3 = st.age < 3 ? st.deck3Count : 0;
  out.push_back(d2);
  for (int i = 0; i < d2; i++) out.push_back(st.deck2[i]);
  out.push_back(d3);
  for (int i = 0; i < d3; i++) out.push_back(st.deck3[i]);
  if (!x) return;

  // ── Leaders / Cities / Armada ──
  auto list = [&](int k, const uint8_t* a) {
    out.push_back(k);
    for (int i = 0; i < k; i++) out.push_back(a[i]);
  };
  out.push_back(int(st.step));
  out.push_back(int(int32_t(st.rngState)));
  for (int p = 0; p < st.n; p++) {
    const PlayerState& pl = st.players[p];
    list(pl.numLeaders, pl.leaders);
    list(pl.numLeaderHand, pl.leaderHand);
    list(pl.numEntombed, pl.entombed);
    out.push_back(pl.diplomacy);
    out.push_back(pl.debt);
    list(pl.stagesBuilt, pl.stageOrder);
    out.push_back(pl.shipyard);
    for (int f = 0; f < 4; f++) out.push_back(pl.fleets[f]);
    list(pl.numIslands, pl.islands);
    out.push_back(pl.numNaval);
    for (int i = 0; i < pl.numNaval; i++) out.push_back(pl.navalTokens[i]);
    out.push_back(pl.freeBlackAge);
  }
  out.push_back(st.hasDraft ? 1 : 0);
  if (st.hasDraft)
    for (int p = 0; p < st.n; p++) list(st.draftCount[p], st.leaderDraft[p]);
  list(st.leaderBoxCount, st.leaderBox);
  for (int l = 0; l < 3; l++) list(st.islandDeckCount[l], st.islandDecks[l]);
  for (int p = 0; p < st.n; p++) {
    if (st.islandOfferCount[p] < 0)
      out.push_back(-1);
    else
      list(st.islandOfferCount[p], st.islandOffers[p]);
  }
  out.push_back(st.boardingCount);
  for (int b = 0; b < st.boardingCount; b++) {
    out.push_back(st.boardings[b].from);
    out.push_back(st.boardings[b].to);
  }
  out.push_back(st.hasTurnEffects ? 1 : 0);
  if (st.hasTurnEffects) {
    for (int p = 0; p < st.n; p++) out.push_back(st.owed[p]);
    for (int p = 0; p < st.n; p++) out.push_back(st.taxes[p]);
    out.push_back(st.explCount);
    for (int e = 0; e < st.explCount; e++) {
      out.push_back(st.explorations[e].seat);
      out.push_back(st.explorations[e].level);
    }
    for (int p = 0; p < st.n; p++) out.push_back(st.gained[p] ? 1 : 0);
  }
  out.push_back(st.hasCoinLoss ? 1 : 0);
  if (st.hasCoinLoss)
    for (int p = 0; p < st.n; p++) out.push_back(st.coinLoss[p]);
  out.push_back(st.pendingCount);
  for (int i = 0; i < st.pendingCount; i++) {
    const PendingItem& q = st.pendingQueue[i];
    out.push_back(pendingCode(q.kind));
    out.push_back(q.player);
    out.push_back(q.count);
    out.push_back(q.level);
  }
}

uint32_t positionHash(const GameState& st) {
  std::vector<int> ints;
  writePosition(st, 0, ints);
  uint32_t h = 0x811c9dc5u;
  for (int v : ints) h = (h ^ uint32_t(v)) * 0x01000193u;
  return h;
}

namespace {
// The expansion block after the decks (cpp-bridge.ts positionInts), clamped like the rest.
void readExpansion(std::istream& in, GameState& st) {
  auto num = [&] {
    int v = 0;
    in >> v;
    return v;
  };
  auto count = [&](int cap) {
    int v = num();
    return v < 0 ? 0 : (v > cap ? cap : v);
  };
  auto ids = [&](int k, uint8_t* a, int limit) {
    for (int i = 0; i < k; i++) {
      int v = num();
      a[i] = uint8_t(v < 0 || v >= limit ? 0 : v);
    }
  };
  int step = num();
  st.step = XStep(step < 0 || step > 3 ? 0 : step);
  st.rngState = uint32_t(num());
  for (int p = 0; p < st.n; p++) {
    PlayerState& pl = st.players[p];
    pl.numLeaders = uint8_t(count(MAX_LEADERS_HELD));
    ids(pl.numLeaders, pl.leaders, NUM_LEADERS);
    pl.numLeaderHand = uint8_t(count(MAX_LEADERS_HELD));
    ids(pl.numLeaderHand, pl.leaderHand, NUM_LEADERS);
    pl.numEntombed = uint8_t(count(MAX_LEADERS_HELD));
    ids(pl.numEntombed, pl.entombed, NUM_LEADERS);
    pl.diplomacy = uint8_t(count(255));
    pl.debt = int16_t(count(10000));
    int so = count(MAX_STAGES);
    const int stages = wonderSide(pl.wonderId, pl.side).numStages;
    ids(so, pl.stageOrder, stages > 0 ? stages : 1);
    int sy = num();
    pl.shipyard = uint8_t(sy < 0 || sy > 7 ? 0 : sy);
    for (int f = 0; f < 4; f++) {
      int v = num();
      pl.fleets[f] = uint8_t(v < 0 || v > LAST_SPACE ? 0 : v);
    }
    pl.numIslands = uint8_t(count(MAX_ISLANDS_HELD));
    ids(pl.numIslands, pl.islands, NUM_ISLANDS);
    pl.numNaval = uint8_t(count(MAX_NAVAL));
    for (int i = 0; i < pl.numNaval; i++) pl.navalTokens[i] = int8_t(num());
    pl.freeBlackAge = uint8_t(count(3));
  }
  st.hasDraft = num() == 1;
  if (st.hasDraft)
    for (int p = 0; p < st.n; p++) {
      st.draftCount[p] = uint8_t(count(DRAFT_HAND));
      ids(st.draftCount[p], st.leaderDraft[p], NUM_LEADERS);
    }
  st.leaderBoxCount = uint8_t(count(MAX_LEADER_BOX));
  ids(st.leaderBoxCount, st.leaderBox, NUM_LEADERS);
  for (int l = 0; l < 3; l++) {
    st.islandDeckCount[l] = uint8_t(count(9));
    ids(st.islandDeckCount[l], st.islandDecks[l], NUM_ISLANDS);
  }
  for (int p = 0; p < st.n; p++) {
    int k = num();
    if (k < 0) {
      st.islandOfferCount[p] = -1;
      continue;
    }
    k = k > 9 ? 9 : k;
    st.islandOfferCount[p] = int8_t(k);
    ids(k, st.islandOffers[p], NUM_ISLANDS);
  }
  st.boardingCount = uint8_t(count(MAX_BOARDINGS));
  for (int b = 0; b < st.boardingCount; b++) {
    int f = num(), t = num();
    st.boardings[b] = {uint8_t(f < 0 || f >= st.n ? 0 : f), uint8_t(t < 0 || t >= st.n ? 0 : t)};
  }
  st.hasTurnEffects = num() == 1;
  if (st.hasTurnEffects) {
    for (int p = 0; p < st.n; p++) st.owed[p] = int16_t(count(10000));
    for (int p = 0; p < st.n; p++) st.taxes[p] = uint8_t(count(255));
    st.explCount = uint8_t(count(MAX_EXPLORATIONS));
    for (int e = 0; e < st.explCount; e++) {
      int s = num(), l = num();
      st.explorations[e] = {uint8_t(s < 0 || s >= st.n ? 0 : s), uint8_t(l < 1 || l > 3 ? 1 : l)};
    }
    for (int p = 0; p < st.n; p++) st.gained[p] = num() == 1;
  }
  st.hasCoinLoss = num() == 1;
  if (st.hasCoinLoss)
    for (int p = 0; p < st.n; p++) st.coinLoss[p] = int16_t(count(10000));
  // The pending queue in full (the base block above carries only Halikarnassos / Babylon).
  int pc = count(MAX_PENDING);
  st.pendingCount = uint8_t(pc);
  static const PendingKind KINDS[] = {
      PendingKind::BabylonSeventh, PendingKind::Halikarnassos, PendingKind::DiscardBuild,
      PendingKind::AdvanceFleet,   PendingKind::AdvanceFleets, PendingKind::Island,
      PendingKind::Telesilla,      PendingKind::Entomb,        PendingKind::RecruitExtra,
  };
  for (int i = 0; i < pc; i++) {
    int k = num(), p = num(), c = num(), l = num();
    PendingItem it{KINDS[k < 0 || k > 8 ? 0 : k], uint8_t(p < 0 || p >= st.n ? 0 : p)};
    it.count = uint8_t(c < 0 || c > 4 ? 0 : c);
    it.level = uint8_t(l < 0 || l > 3 ? 0 : l);
    st.pendingQueue[i] = it;
  }
}
}  // namespace

// Parse the integer position; counts/ids are clamped so a malformed payload
// yields a harmless state (matchCanon then misses -> the server plays
// Architect instead) rather than a buffer overflow. Returns false on stream failure.
bool readPosition(std::istream& in, GameState& st, int& seat) {
  auto count = [&](int cap) {
    int n;
    in >> n;
    return n < 0 ? 0 : (n > cap ? cap : n);
  };
  int n, age, turn, phase, edifice;
  in >> seat >> n >> age >> turn >> phase >> edifice;
  // The sixth int: bit 0 Edifice, bits 1-3 Leaders / Cities / Armada.
  const uint8_t xflags = uint8_t(edifice < 0 ? 0 : (edifice >> 1) & 7);
  st.xflags = xflags;
  const int numCards = xflags ? NUM_ALL_CARD_TYPES : NUM_CARD_TYPES;
  auto cardId = [&] {
    int id;
    in >> id;
    return uint8_t(id < 0 || id >= numCards ? 0 : id);
  };
  st.n = uint8_t(n < MIN_N || n > MAX_N ? MIN_N : n);
  if (seat < 0 || seat >= st.n) seat = 0;
  st.age = uint8_t(age < 1 || age > 3 ? 1 : age);
  const int minTurn = xflags ? 0 : 1, maxTurn = xflags ? 8 : 7;
  st.turn = uint8_t(turn < minTurn || turn > maxTurn ? 1 : turn);
  st.phase = phase == 1 ? Phase::Pending : Phase::Selecting;
  if (xflags && phase == 2) st.phase = Phase::Revealing;
  if (xflags && phase == 3) st.phase = Phase::GameOver;
  for (int p = 0; p < st.n; p++) {
    PlayerState& pl = st.players[p];
    int w, side, stages, coins;
    in >> w >> side >> stages >> coins;
    pl.wonderId = uint8_t(w < 0 || w >= (xflags ? NUM_ALL_WONDERS : NUM_WONDERS) ? 0 : w);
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
  int pc = count(xflags ? MAX_PENDING : 2 * st.n);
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
  if (xflags) {
    readExpansion(in, st);
    // The choices the engine makes for a seat with nothing to decide (no Leader to
    // recruit, no coins to lose) are public: preset them as xengine.cpp does. Every
    // other seat's choice stays unmade (a pick it may already have sent is hidden).
    if (st.phase == Phase::Selecting && (st.step == XStep::Recruit || st.step == XStep::CoinLoss))
      for (int i = 0; i < st.n; i++) {
        const bool idle = st.step == XStep::Recruit
                              ? st.players[i].numLeaderHand == 0
                              : st.coinLoss[i] == 0 || st.players[i].coins == 0;
        if (!idle) continue;
        st.hasSelection[i] = true;
        st.selections[i] = Move{};
        st.selections[i].kind = st.step == XStep::Recruit ? MoveKind::SkipPending : MoveKind::PayLoss;
      }
  }
  return !in.fail();
}

// The game so far, after the position: reveals then pending plays (see
// ai/cpp-bridge.ts serializeHistory). Malformed input just shortens it.
// With expansions a Recruitment turn is turn 0 and a Leader is 200 + its LEADERS id.
bool readHistory(std::istream& in, const GameState& st, History& h) {
  const bool x = st.xflags != 0;
  auto clampKind = [](int k) { return uint8_t(k < 0 || k > 3 ? 3 : k); };
  auto play = [&](int k, int c) {
    HistPlay p;
    p.kind = clampKind(k);
    if (x && c >= 200 && c < 200 + NUM_LEADERS) {
      p.leader = true;
      p.card = uint8_t(c - 200);
    } else {
      p.card = uint8_t(c < 0 || c >= (x ? NUM_ALL_CARD_TYPES : NUM_CARD_TYPES) ? 0 : c);
    }
    return p;
  };
  const int maxTurns = x ? 3 * (MAX_AGE_TURNS + 1) : 3 * TURNS_PER_AGE;
  int turns = 0;
  if (!(in >> turns)) return false;
  for (int t = 0; t < turns && t < maxTurns; t++) {
    HistTurn ht;
    int age, turn;
    in >> age >> turn;
    ht.age = uint8_t(age < 1 || age > 3 ? 1 : age);
    ht.turn = uint8_t(turn < (x ? 0 : 1) || turn > (x ? MAX_AGE_TURNS : TURNS_PER_AGE) ? 1 : turn);
    for (int i = 0; i < st.n; i++) {
      int k, c;
      in >> k >> c;
      ht.plays[i] = play(k, c);
    }
    h.turns.push_back(ht);
  }
  int pend = 0;
  in >> pend;
  for (int p = 0; p < pend && p < (x ? 512 : 64); p++) {
    HistPending hp;
    int age, seat, halik, k, c;
    in >> age >> seat >> halik >> k >> c;
    hp.age = uint8_t(age < 1 || age > 3 ? 1 : age);
    hp.seat = uint8_t(seat < 0 || seat >= st.n ? 0 : seat);
    hp.halikarnassos = halik == 1;
    hp.play = play(k, c);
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
  const int maxSnaps = st.xflags ? 3 * (MAX_AGE_TURNS + 1) : 3 * TURNS_PER_AGE;
  for (int k = 0; k < snaps && k < maxSnaps; k++) {
    GameState g;
    int seat = 0;
    if (!readPosition(in, g, seat) || g.n != st.n) {
      h.snaps.clear();
      return;
    }
    h.snaps.push_back(g);
  }
  if (snaps > maxSnaps) return;
  // Leaders: the draft's deal — 1 and every seat's 4 Leaders (LEADERS ids), or 0.
  int dealt = 0;
  if (!st.xflags || !(in >> dealt) || dealt != 1) return;
  History tmp;
  for (int i = 0; i < st.n; i++)
    for (int k = 0; k < DRAFT_HAND; k++) {
      int l = -1;
      if (!(in >> l) || l < 0 || l >= NUM_LEADERS) return;
      tmp.deal[i][k] = uint8_t(l);
    }
  h.hasDeal = true;
  std::copy(&tmp.deal[0][0], &tmp.deal[0][0] + MAX_N * DRAFT_HAND, &h.deal[0][0]);
}

}  // namespace sw
