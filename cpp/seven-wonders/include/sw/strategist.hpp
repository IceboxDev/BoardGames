// Strategist — the Hard AI. A determinized rollout search that models every
// other seat as Architect: each candidate move is played out to the end of the
// game in sampled worlds consistent with what this seat knows (other hands it
// hasn't seen, the decks of later Ages), the other seats answering as Architect
// would and this seat continuing with Architect's play. The move with the best
// win rate (plus a little for margin) is played. Candidates and worlds are
// shared, so the comparison between moves is paired.
#pragma once
#include <cstdint>
#include <vector>

#include "sw/architect.hpp"
#include "sw/infoset.hpp"
#include "sw/move.hpp"
#include "sw/rules.hpp"
#include "sw/state.hpp"

namespace sw {

// One root candidate after a search: how often it was tried and its mean reward.
// `source` says which search produced it, so training can treat them apart:
// a tree search's visit shares, the exact endgame's single proven move, or the
// flat search (every candidate tried in every world, visits = worlds).
enum class RootSource : uint8_t { Tree = 0, Endgame = 1, Flat = 2 };
struct RootStat {
  Move move;
  int visits = 0;
  double value = 0;
  RootSource source = RootSource::Tree;
};

struct StrategistConfig {
  int worlds = 32;          // flat search: sampled worlds per decision
  int candidates = 10;      // moves kept after Architect's ranking (best split per card use)
  double marginWeight = 0.002;  // reward = win + marginWeight * (my score - best other)
  uint32_t seed = 1;
  // Tree search over this seat's own future moves (0 = the flat one-move search).
  int iterations = 0;
  // Independent tree searches per decision (each `iterations` passes, its own
  // worlds and seed); their root visits and rewards are summed. 1 = one tree.
  int roots = 1;
  double explore = 0.7;     // UCB exploration constant
  int treeCandidates = 6;   // moves considered at decisions below the root
  // Benchmark only (never live): 1 = search the true state, hidden cards and
  // all (an upper bound); 2 = true hands and pile, later decks sampled;
  // 3 = true later decks, hands sampled.
  int peek = 0;
  // Weights this seat plays with in its own rollouts and candidate ranking
  // (null = Architect's own). The others are always modelled as Architect.
  const ArchitectWeights* self = nullptr;
  // Past the current Age, rollouts drop Architect's hate-draft term for every
  // seat (~1.8x faster; those hands are sampled anyway).
  bool fastLater = false;
  int fastLevel = 1;  // 2 = also drop the economy term past the current Age
  // Score new tree leaves with this value net instead of playing them out.
  const struct ValueNet* net = nullptr;
  bool netHybrid = false;  // play the leaf's Age out first, then ask the net
  // Below the root, branch on the hand this seat is handed next, so each later
  // decision is planned for the hand it would actually hold.
  bool branchObs = false;
  // Exact endgame: in Age III's last `endgameTurns` turns, once every hand is
  // known and every other seat is a known Architect, search every move sequence
  // exactly (0 = off); give up past `endgameNodes` and search as usual.
  int endgameTurns = 0;
  // Seats not known to be Architect: 0 = predicted as Architect; 1 = a family of
  // players weighted by how well each predicted their picks; 2 = the move the
  // value net rates best for them (needs `net`); 3 = the policy net's move
  // (needs `policy`).
  int oppModel = 0;
  // Weights a seat NOT known to be Architect plays by in this search's rollouts
  // and predictions (null = default Architect, every run before b43). Known
  // Architects stay exact. `oppw=tuned` points it at tunedWeights(n): unknown
  // opponents (a person, another AI) are modelled as the strongest heuristic.
  const ArchitectWeights* oppWeights = nullptr;
  // A self-play policy (rl.hpp, `sw7 rlgen` / train/rl_train.py) playing the
  // rollouts' selections greedily (b43, arena rollpol=): for my own seat when
  // rolloutPolicyMe, for every seat not known to be Architect when
  // rolloutPolicyOpp (known Architects stay exact; pending decisions stay
  // Architect's). Null = Architect everywhere, as before.
  const struct PolicyNet* rolloutPolicy = nullptr;
  bool rolloutPolicyMe = true, rolloutPolicyOpp = true;
  // Rank this seat's candidates by the policy net (or, without one, the value
  // net) instead of Architect.
  bool netCands = false;
  // oppModel 3: seats not known to be Architect play the policy net's move.
  const struct PolicyNet* policy = nullptr;
  // PUCT selection in the tree, with the policy net's priors (needs `policy`).
  bool puct = false;
  long endgameNodes = 400000;
  // Hand inference (infoset.hpp AgeInference): proposals per hand, repair swaps,
  // and Metropolis steps toward the exact posterior (0 = off).
  int inferTries = 32, inferRepairs = 200, inferMcmc = 0;
  // When set, filled with every root candidate's statistics (for traces).
  std::vector<RootStat>* root = nullptr;
  // Plan portfolio (empty = off): one tree per plan, my own seat following that
  // plan's weights in every rollout and candidate list; the opponents and worlds
  // are the same in every tree (common seeds). The plan whose best root move
  // scores highest wins, but plan 0 is kept unless another beats it by
  // `planMargin`; its most visited move is played. A null entry = Architect.
  std::vector<const ArchitectWeights*> plans;
  int planIters = 0;          // passes per plan tree (0 = `iterations`)
  double planMargin = 0;      // root value a plan must beat plan 0 by
  bool planRollout = false;   // plans after the first: play leaves out, no net
  // Per-plan leaf nets (aligned with `plans`; missing/null = `net`).
  std::vector<const ValueNet*> planNets;
  // Leaders / Cities / Armada (strategistMove there drops the nets, the exact
  // endgame and the plans: they read base positions only): tree passes and
  // sampled worlds per decision in such a game (0 = `iterations` / `worlds`).
  int xIterations = 0;
  int xWorlds = 0;
  // Leaders / Cities / Armada: a full play-out costs ~0.2 s at 7 seats (Mason
  // solves every seat's trades on every move), so a leaf is played on for
  // `xLeafRounds` more rounds (-1 = to its Age's end, -2 = to the game's end) and
  // then valued by Mason's own position evaluation (xarchitectEvaluate): the
  // chance of finishing first from the gap to the best other seat, at
  // `xLeafScale` points per logistic unit.
  int xLeafRounds = 1;
  double xLeafScale = 4.0;
  // Leaders / Cities / Armada: Scholar-X (xpolicy.hpp, the SWP3 net) in the search.
  // xPolicyOpp: every seat not known to be Architect answers with the net's greedy
  // move in the tree and the leaf play-on; xPolicyMe: my own seat's play-on too;
  // xPolicyCands: the net's top k card uses join Mason's candidates at every node of
  // mine (0 = Mason's alone). Null net or a base game: nothing changes.
  const struct XPolicyNet* xPolicy = nullptr;
  bool xPolicyOpp = false, xPolicyMe = false;
  int xPolicyCands = 0;
  // > 0: PUCT at my nodes with Scholar-X's priors over the candidates, this constant
  // (0 = UCB1 with `explore`, as before).
  double xPuct = 0;
  // Opponent model robustness (xPolicyOpp seats only). xOppTau > 0: each opponent
  // move is sampled from Scholar-X at this temperature instead of its greedy move;
  // xOppMason in (0,1]: each opponent move is Mason's with this probability (a mixed
  // model of an unknown player). 0 / 0 = the greedy net, as before.
  double xOppTau = 0;
  double xOppMason = 0;
  // Adaptive opponent model (xPolicyOpp seats). Each opponent's past picks that this seat can
  // reconstruct exactly (a hand it later held, every card taken from it face up since) are
  // checked against Scholar-X's pick there; the agreement rate (a Beta posterior mean, prior
  // xAdaptPrior worth 10 moves) is the share of its moves taken to be Scholar-X's. In the
  // search each of its moves is Scholar-X's with that probability, else the alternative:
  // 1 = Mason's move, 2 = Scholar-X sampled at temperature 1. 0 = off (the net, greedy).
  // 3 = a greedy move of one of xAltNets (other Scholar-X generations), drawn per move.
  int xAdapt = 0;
  std::vector<const XPolicyNet*> xAltNets;
  double xAdaptPrior = 0.95;
  // When set, filled with the plan chosen and each plan's best root value.
  struct PlanReport* planReport = nullptr;
};

struct PlanReport {
  int chosen = -1;               // -1 = the portfolio didn't run (endgame, one move)
  std::vector<double> value;     // per plan: its most visited root move's mean reward
  std::vector<int> visits;       // per plan: that move's visits
  std::vector<Move> move;        // per plan: that move
};

// For tests: the weights `seat` plays by in a rollout at `age` of a search that
// `me` started in `searchAge` (fast settings as in StrategistConfig).
ArchitectWeights rolloutWeightsAt(int seat, int me, const ArchitectWeights* self, int age, bool fastLater,
                                  int fastLevel, int searchAge);

// What the no-net search's own play-out gives `me` from `st`, every other seat
// playing Architect: reward = win + cfg.marginWeight * margin (`win` / `margin`
// filled when given). `searchAge` is the Age of the search that reached `st`
// (fast weights from searchAge + 1, as cfg says). A hybrid leaf (an Age just
// finished) has searchAge = st.age - 1: this is the number its net stands in
// for, so it labels the leaf data (`sw7 leafdata`) and judges nets (`sw7 leafbench`).
double rolloutReward(const GameState& st, int me, const StrategistConfig& cfg, int searchAge,
                     double* win = nullptr, int* margin = nullptr);

// For tests: the search's candidate list for `me` (Architect's favourites first,
// one payment per card use, never paying for a card Olympia builds free).
void searchCandidates(const GameState& st, int me, int k, std::vector<Move>& out);

// The weight set tuned for Strategist's own seat at each table size (null = none).
const ArchitectWeights* strategistSelfWeights(int n);

// `history` is the game so far (every reveal and pending play): the hidden
// cards are sampled from what `me` saw in it (infoset.hpp), never from `st`'s
// own hidden hands, decks or face-down cards.
Move strategistMove(const GameState& st, int me, const StrategistConfig& cfg, const History& history);

// The opponent model's posterior: for each seat, the probability of each family
// member (0 Architect, 1 science-heavy Architect, 2..7 Architect variants,
// 8..11 style bots: science, military, civilian, commercial). Known Architects
// are certain. For tests and traces.
std::vector<std::vector<double>> opponentPosterior(const GameState& st, int me, const History& h);
// Family member `model`'s move for `seat` (`rng` only for the style bots).
Move opponentModelMove(const GameState& st, int seat, int model, Rng& rng);
// The value net's strong-play move for `seat` (the oppModel-2 prediction).
Move opponentNetMove(const GameState& st, int seat, const ValueNet& net);
Move opponentPolicyMove(const GameState& st, int seat, const PolicyNet& pol);
// The net's value for each legal move of `seat` (repeat uses -1e300); best index.
int opponentNetRank(const GameState& st, int seat, const ValueNet& net, MoveBuffer& legal, double* values);

}  // namespace sw
