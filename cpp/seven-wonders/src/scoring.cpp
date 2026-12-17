#include "sw/scoring.hpp"

#include <algorithm>
#include <vector>

#include "sw/board.hpp"
#include "sw/edifice.hpp"
#include "sw/prof.hpp"
#include "sw/wonders.hpp"
#include "sw/xengine.hpp"

namespace sw {

static int scoreScienceSlow(const int counts[3], int wildcards);

// Tabled for the counts a game reaches (each symbol <= 11, wildcards <= 7);
// beyond that, the brute force.
int scoreScience(const int counts[3], int wildcards) {
  constexpr int C = 12, Wd = 8;
  static const std::vector<int16_t> table = [] {
    std::vector<int16_t> t(C * C * C * Wd);
    for (int a = 0; a < C; a++)
      for (int b = 0; b < C; b++)
        for (int c = 0; c < C; c++)
          for (int w = 0; w < Wd; w++) {
            int k[3] = {a, b, c};
            t[((a * C + b) * C + c) * Wd + w] = int16_t(scoreScienceSlow(k, w));
          }
    return t;
  }();
  if (counts[0] < C && counts[1] < C && counts[2] < C && wildcards < Wd && counts[0] >= 0 &&
      counts[1] >= 0 && counts[2] >= 0 && wildcards >= 0)
    return table[((counts[0] * C + counts[1]) * C + counts[2]) * Wd + wildcards];
  return scoreScienceSlow(counts, wildcards);
}

static int scoreScienceSlow(const int counts[3], int wildcards) {
  if (wildcards == 0) {
    int sum = 0, mn = counts[0];
    for (int i = 0; i < 3; i++) {
      sum += counts[i] * counts[i];
      mn = std::min(mn, counts[i]);
    }
    return sum + 7 * mn;
  }
  int best = 0;
  for (int s = 0; s < 3; s++) {
    int c[3] = {counts[0], counts[1], counts[2]};
    c[s]++;
    best = std::max(best, scoreScienceSlow(c, wildcards - 1));
  }
  return best;
}

void scienceProfile(const PlayerState& p, int counts[3], int& wild) {
  counts[0] = counts[1] = counts[2] = 0;
  wild = 0;
  auto scan = [&](const Effect& e) {
    if (e.kind == EffectKind::Science) counts[e.science]++;
    if (e.kind == EffectKind::ScienceWildcard) wild++;
  };
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    for (int e = 0; e < c.numEffects; e++) scan(c.effects[e]);
  }
  const WonderSide& ws = wonderSide(p.wonderId, p.side);
  for (int s = 0; s < p.stagesBuilt; s++)
    for (int e = 0; e < ws.stages[s].numEffects; e++) scan(ws.stages[s].effects[e]);
}

static int endGamePoints(const Effect& e, const GameState& st, int pi) {
  switch (e.kind) {
    case EffectKind::Points:
      return e.amount;
    case EffectKind::PointsPerCard:
      return e.amount *
             scopedSum(st, pi, e.scopes, [&](const PlayerState& p) { return countColor(p, e.color); });
    case EffectKind::PointsPerStage:
      return e.amount *
             scopedSum(st, pi, e.scopes, [&](const PlayerState& p) { return int(p.stagesBuilt); });
    case EffectKind::PointsIfWonderComplete: {
      const PlayerState& p = st.players[pi];
      return p.stagesBuilt == wonderSide(p.wonderId, p.side).numStages ? e.amount : 0;
    }
    default:
      return 0;
  }
}

// A single purple card's end-game value on player pi's board (wildcard = science delta).
static int guildValue(const Card& c, const GameState& st, int pi) {
  int val = 0;
  int counts[3], wild;
  bool profiled = false;
  for (int e = 0; e < c.numEffects; e++) {
    if (c.effects[e].kind == EffectKind::ScienceWildcard) {
      if (!profiled) {
        scienceProfile(st.players[pi], counts, wild);
        profiled = true;
      }
      val += scoreScience(counts, wild + 1) - scoreScience(counts, wild);
    } else {
      val += endGamePoints(c.effects[e], st, pi);
    }
  }
  return val;
}

// The most valuable guild on pi's own board (Edifice duplicate-guild reward).
static int bestOwnGuildValue(const GameState& st, int pi) {
  int best = 0;
  const PlayerState& p = st.players[pi];
  for (int t = 0; t < p.numTableau; t++) {
    const Card& c = cardType(p.tableau[t]);
    if (c.color != Purple) continue;
    best = std::max(best, guildValue(c, st, pi));
  }
  return best;
}

static int distinctColors(const PlayerState& p) {
  uint8_t mask = 0;
  for (int t = 0; t < p.numTableau; t++) mask |= uint8_t(1u << cardType(p.tableau[t]).color);
  return __builtin_popcount(mask);
}

static bool participant(const EdSlot& ed, int pi) {
  for (int i = 0; i < ed.numParticipants; i++)
    if (ed.participants[i] == pi) return true;
  return false;
}

static int scoreEdifice(const GameState& st, int pi) {
  const PlayerState& p = st.players[pi];
  int pts = 0;
  for (int k = 0; k < p.numVictory; k++) pts += p.victoryTokens[k];
  for (int k = 0; k < p.numDebt; k++) pts += p.debtTokens[k];
  for (int e = 0; e < st.edificeCount; e++) {
    const EdSlot& slot = st.edifices[e];
    if (slot.status != EdStatus::Built || !participant(slot, pi)) continue;
    const Edifice& def = EDIFICES[slot.edificeId];
    for (int r = 0; r < def.numRewards; r++) {
      switch (def.rewards[r].kind) {
        case EdRewardKind::PointsPerWonderStage: pts += p.stagesBuilt; break;
        case EdRewardKind::PointsPerBlue: pts += countColor(p, Blue); break;
        case EdRewardKind::PointsPerColor: pts += distinctColors(p); break;
        case EdRewardKind::PointsPerBrownGreySet:
          pts += def.rewards[r].amount * std::min(countColor(p, Brown), countColor(p, Grey));
          break;
        case EdRewardKind::DuplicateGuild: pts += bestOwnGuildValue(st, pi); break;
        default: break;  // coins/shield/token/production resolved at construction
      }
    }
  }
  return pts;
}

int edificeScore(const GameState& st, int seat) { return scoreEdifice(st, seat); }

ScoreBreakdown scoreSeat(const GameState& st, int i) {
  SW_PROF(Score);
  if (st.xflags) return xScoreFinal(st).breakdowns[i];
  {
    const PlayerState& p = st.players[i];

    int military = 0;
    for (int k = 0; k < p.numTokens; k++) military += p.militaryTokens[k];
    int coins = p.coins / 3;  // coins are always >= 0 (penalties take debt)

    int wonder = 0, civ = 0, com = 0, guilds = 0;
    for (int t = 0; t < p.numTableau; t++) {
      const Card& c = cardType(p.tableau[t]);
      for (int e = 0; e < c.numEffects; e++) {
        int pts = endGamePoints(c.effects[e], st, i);
        if (c.color == Blue)
          civ += pts;
        else if (c.color == Yellow)
          com += pts;
        else if (c.color == Purple)
          guilds += pts;
      }
    }
    const WonderSide& ws = wonderSide(p.wonderId, p.side);
    for (int s = 0; s < p.stagesBuilt; s++)
      for (int e = 0; e < ws.stages[s].numEffects; e++)
        wonder += endGamePoints(ws.stages[s].effects[e], st, i);

    int counts[3], wild;
    scienceProfile(p, counts, wild);
    int science = scoreScience(counts, wild);
    int edifice = scoreEdifice(st, i);

    int total = military + coins + wonder + civ + com + guilds + science + edifice;
    return {military, coins, wonder, civ, com, guilds, science, edifice, total};
  }
}

GameResult scoreFinal(const GameState& st) {
  if (st.xflags) return xScoreFinal(st);
  GameResult res;
  for (int i = 0; i < st.n; i++) {
    res.breakdowns[i] = scoreSeat(st, i);
    res.totals[i] = res.breakdowns[i].total;
  }

  int winner = 0;
  for (int i = 1; i < st.n; i++) {
    bool better = res.totals[i] > res.totals[winner] ||
                  (res.totals[i] == res.totals[winner] &&
                   st.players[i].coins > st.players[winner].coins);
    if (better) winner = i;
  }
  res.winner = winner;
  return res;
}

}  // namespace sw
