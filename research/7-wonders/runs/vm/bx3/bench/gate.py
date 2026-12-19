#!/usr/bin/env python3
"""Promotion gate: candidate arms against the live baseline, paired, at several table sizes.

usage: gate.py NAME --arm "net=sp/x.value.bin ..."            one arm
       gate.py FAMILY --add a "iters=10000 ..." --add b "..."  several arms, judged together
               [--base "..."] [--sizes 3,5,7] [--opps arch,tuned,arch+tuned] [--games 128] [--set NAME]
               [--block 256] [--aa 3] [--primary arch] [--no-stop] [--latency-budget 6000 --latency-games 2]
               [--threads 12] [--sw7 ./build/sw7] [--dir gate] [--changelog sp/CHANGELOG.md] [--note "..."]

- Every cell (size x opponent) plays every arm and the baseline on the same deals.
  The deal set defaults to "G-<NAME>", fresh for each gate (`--set` replays one).
  An opponent "a+b" is a table whose other seats are drawn from a and b (arena
  `opp=a,b`). The baseline's cells are played before the arms', block by block.
- --decide margin (b43, the train-review's Fix 1): the decision statistic is the paired SCORE
  MARGIN (my score minus the best other seat's), a paired z-test pooled over the primary cells;
  wins become a guard (REJECT when the baseline wins significantly more, pooled or in any cell at
  p < 0.01). The A/A floor, the Holm adjustment, the interim stop and futility then all use the
  margin z. Margin carries several times the information of win/loss per game at 6-7 seats
  (H1 it9k, H6 nonet: margin CI clear of 0, wins NULL). Not for arms that change the reward
  toward margin itself (mw=): the script warns.
- Every report also gives each side's mean finishing rank (1 = first) per cell and pooled.
- The decision is on WINS by default (--decide wins) — the goal is a win rate, and a margin interval
  promoted two arms (valR2, polP4) that did not replicate. Per arm, over all its
  cells pooled: exact sign test on the deals only one side won. The p-values are
  Holm-adjusted across the arms (controls and skipped arms excluded).
    REJECT  the baseline wins significantly more pooled (p < 0.05), or some cell
            shows the baseline ahead at p < 0.01;
    PROMOTE Holm-adjusted pooled p < 0.05 with the arm ahead, AND the arm's z beats
            every A/A control's |z| (see --aa);
    NULL    otherwise.
  Margins are reported, never decisive.
- Sequential (--block B < --games G): the deals are played in blocks of B per cell,
  with a look after each block. An arm stops early when its pooled p < 0.001
  (Haybittle-Peto: either way; interim looks this strict cost the final test
  almost nothing), or for futility: behind by a standard error at the first look,
  not ahead at a later one. Every verdict uses the deals the arm actually played.
  --block defaults to --games: one look, the old fixed gate.
- A/A controls (--aa K, default 0): K arms with the baseline's settings plus
  sseed=1..K — same deals, different search luck — played on the first block.
  Their largest |z| is the noise yardstick every arm's z must beat; their verdicts
  should be NULL.
- Identical arms are not played: an arm whose settings, with every net= / policy=
  file replaced by its content hash, equal the baseline's or an earlier arm's is
  SKIPPED (a warm start that kept its starting weights writes a byte-identical net).
- Cells are cached by content: <dir>/<arm>/<key>-<set>-n<n>-<opp>-b<block>.jsonl,
  where <key> hashes the settings with file contents. A reused file must carry the
  same set, size, opponents, deal indices and settings in its config line; any
  other file is moved aside (.stale) and played again. A cell with fewer paired
  deals than it should have is an error, never a silent zero.
- Latency (--latency-budget MS, default 6000: the server gives `sw7 move` 8000 ms,
  SW7_TIMEOUT_MS, before the seat plays Architect; 0 turns the check off): an arm that
  would be promoted also plays
  --latency-games games alone (threads=1) at the largest size and first opponent;
  a p95 decision time above the budget makes it REJECT (latency). The loaded
  gate's own per-decision p50/p95 are reported for every cell either way.
- Evidence accumulates: every arm's pooled counts go to <dir>/evidence.jsonl,
  keyed by content (arm_ckey, base_ckey) and, for rows written before content
  keys, by settings text (arm_key, base_key: such legacy rows are flagged). The
  first set an arm is gated on is its DISCOVERY set (biased upward by the act of
  selecting it); only later sets CONFIRM. An arm is "confirmed" when the later
  sets, pooled, have it ahead at p < 0.05. A PROMOTE without confirmation is
  provisional: gate it again on a fresh set before changing anything live.
- Goal endpoint (--primary OPPS, default: every opponent): the verdict and the stopping
  rule read only the primary cells pooled (the goal is "beat N-1 Architects": --primary
  arch). The other opponents are GUARDS: an arm whose guard cells, pooled, have the
  baseline ahead at p < 0.05 is REJECTed (guard), as is any single cell at p < 0.01.
  Pooling everything hid opposite effects (H1 peek2: +93 vs arch, -8 vs tuned).
- --no-stop: play every block (a diagnostic, e.g. a peek= ceiling, wants the absolute
  rate on all deals, not an early verdict).
- Provably identical cells: when an arm's first block of a cell reproduces the
  baseline exactly (every seat's score in every deal, at least --same-min deals), its
  later blocks of that cell are not played: the baseline's games stand in for them
  and the cell is marked "identical" (H2: every opponent-model arm vs Architect,
  where oppmodel cannot act, replayed the baseline to the last point). An arm whose
  every primary cell is identical stops after that look: it cannot move the goal.
- Guards against a gate that measured nothing: a cell with 0 deals is an error, and an
  arm whose primary cells have 0 discordant deals (every deal won or lost by both)
  is NULL with that said, never "no significant change" (H6-era runs read a broken
  arm as a null).
- Time: every cell and the pooled result report seconds per game and the arm's time
  ratio (its total decision time / the baseline's). An arm that wins by thinking
  longer is a different claim from one that wins at equal time; the ratio is in
  every report and changelog line so the two are never confused.
- Frozen goal sets (names starting "GOAL"): reserved for reporting the goal, never
  for choosing between arms. Gating on one needs --goal-report, which also turns off
  early stopping (a goal number is an absolute rate over every deal).
- The A/A floor comes from this run's controls, or, when it has none, from earlier
  controls in the evidence on the same deal set and baseline (H2P printed a floor of
  0.00 from 0 controls). With neither, PROMOTE is not possible.
- Goal line: per size, the baseline's and every arm's win rate (95% Wilson interval)
  against the primary opponents, in the log and the changelog.
- Provenance: the binary's sha1 and the arena's src_hash/git fields go into gate.json
  and the changelog.
- Writes <dir>/<arm>/gate.json per arm, <dir>/<NAME>.family.json for a batch,
  and one changelog entry at the top of the changelog.
"""
import argparse
import hashlib
import json
import math
import os
import shlex
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import load, sign_test, wilson  # noqa: E402

LIVE = "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
INTERIM_P = 0.001  # Haybittle-Peto boundary at interim looks
FILE_KEYS = ("net", "policy")  # settings whose value is a file: keyed by its content

p = argparse.ArgumentParser()
p.add_argument("name")
p.add_argument("--arm", help="arena settings of the one candidate (named NAME)")
p.add_argument("--add", nargs=2, action="append", metavar=("ARM", "SETTINGS"), default=[],
               help="one candidate of a family (repeatable)")
p.add_argument("--base", default=LIVE, help=f"arena settings of the baseline (default: live, {LIVE})")
p.add_argument("--sizes", default="3,5,7")
p.add_argument("--opps", default="arch,tuned", help="comma list of cells; a+b = seats drawn from a and b")
p.add_argument("--games", type=int, default=128, help="deals per cell at most")
p.add_argument("--block", type=int, default=0, help="deals per cell per look (default: --games, one look)")
p.add_argument("--aa", type=int, default=0, help="A/A control arms (baseline + sseed=k), first block only")
p.add_argument("--primary", default="", help="comma list of the opponents that decide (default: all); the rest guard")
p.add_argument("--no-stop", action="store_true", help="no early stopping: play every block (diagnostics)")
p.add_argument("--same-min", type=int, default=128, help="deals a cell must reproduce exactly to count as identical")
p.add_argument("--latency-budget", type=float, default=6000,
               help="p95 ms per decision allowed alone (default 6000, under the server's 8000 ms timeout; 0: no check)")
p.add_argument("--latency-games", type=int, default=2)
p.add_argument("--goal-report", action="store_true",
               help="allow a frozen GOAL* deal set (reporting only; implies --no-stop)")
p.add_argument("--set")
p.add_argument("--threads", type=int, default=12)
p.add_argument("--sw7", default="./build/sw7")
p.add_argument("--dir", default="gate")
p.add_argument("--changelog", default="sp/CHANGELOG.md")
p.add_argument("--note", default="")
p.add_argument("--allow-confound", action="append", default=[], metavar="ARM",
               help="accept ARM differing from --base in compute (iters/worlds/roots/piters) AND other settings")
p.add_argument("--decide", choices=("wins", "margin"), default="wins",
               help="decision statistic: paired wins (sign test, default) or paired margin (z-test; wins guard)")
args = p.parse_args()
if bool(args.arm) == bool(args.add):
    p.error("give either --arm (one candidate) or --add (several), not both and not neither")
arms = [(args.name, args.arm)] if args.arm else [(a, s) for a, s in args.add]
controls = [(f"aa{k}", f"{args.base} sseed={k}") for k in range(1, args.aa + 1)]
names = [a for a, _ in arms] + [a for a, _ in controls]
if len(set(names)) != len(names):
    p.error("arm names must differ (aa1.. are taken by --aa)")
block = args.block or args.games
if block <= 0 or block > args.games:
    p.error("--block must be 1..--games")
looks = math.ceil(args.games / block)
if args.decide == "margin" and any("mw=" in s_ for _, s_ in arms):
    print("WARNING: --decide margin with an arm that sets mw= (a margin-weighted reward): its margin gain is "
          "partly built in; read its wins", flush=True)

# Fix 5 guards (/train-review 2026-12-14): L2's roll6 ran iters=600 against live's 3000 and lost
# -65 points — compute, not the idea. An arm that changes compute AND anything else is refused.
def _sdict(st):
    return dict(t.partition("=")[::2] for t in shlex.split(st))


_COMPUTE = {"iters", "worlds", "roots", "piters"}
_OPP_MODEL = {"oppw", "oppmodel", "rollpol", "rollwho", "policy"}
_base = _sdict(args.base)
gate_warnings = []
for _name, _st in arms:
    _d = {k for k in set(_sdict(_st)) | set(_base) if _sdict(_st).get(k) != _base.get(k)}
    if _d & _COMPUTE and _d - _COMPUTE and _name not in args.allow_confound:
        p.error(f"arm {_name} differs from the base in compute ({', '.join(sorted(_d & _COMPUTE))}) AND in "
                f"{', '.join(sorted(_d - _COMPUTE))}: match the compute or pass --allow-confound {_name}")
    if _d & _OPP_MODEL and all(o.split("+")[0] in ("arch", "tuned", "tunedx", "noisy", "mix") and
                               all(x in ("arch", "tuned", "tunedx", "noisy", "mix") for x in o.split("+"))
                               for o in args.opps.split(",")):
        gate_warnings.append(f"arm {_name} changes the opponent model ({', '.join(sorted(_d & _OPP_MODEL))}) but "
                             f"every opponent is Architect-family, where Architect modelling is exact: use "
                             f"league.py --learned/--copies")
if args.games < 512 and not args.goal_report:
    gate_warnings.append(f"--games {args.games} < 512 deals per cell: underpowered for effects under ~1 point")
for _w in gate_warnings:
    print(f"WARNING: {_w}", flush=True)

try:
    with open("/proc/self/oom_score_adj", "w") as f:
        f.write("1000")
    os.nice(15)
except OSError:
    pass

deal_set = args.set or f"G-{args.name}"
if deal_set.upper().startswith("GOAL") and not args.goal_report:
    p.error(f"set {deal_set} is a frozen goal set: only --goal-report runs use it (never to choose an arm)")
if args.goal_report:
    args.no_stop = True
sizes = [int(x) for x in args.sizes.split(",")]
opps = args.opps.split(",")
cells_spec = [(n, o) for n in sizes for o in opps]
primary = args.primary.split(",") if args.primary else list(opps)
if any(o not in opps for o in primary):
    p.error("--primary must name opponents from --opps")
guards = [o for o in opps if o not in primary]
evidence_path = os.path.join(args.dir, "evidence.jsonl")


def key(settings):
    """Legacy key: the settings text (paths, not contents)."""
    return hashlib.sha1(" ".join(sorted(shlex.split(settings))).encode()).hexdigest()[:10]


_content_cache = {}


def content_hash(path):
    if path not in _content_cache:
        h = hashlib.sha1()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        _content_cache[path] = h.hexdigest()[:16]
    return _content_cache[path]


def canon(settings):
    """The settings with every file argument replaced by its content hash, sorted."""
    out = []
    for t in shlex.split(settings):
        k, _, v = t.partition("=")
        if k in FILE_KEYS and v:
            if not os.path.exists(v):
                raise SystemExit(f"{k}={v}: no such file")
            t = f"{k}=sha1:{content_hash(v)}"
        out.append(t)
    return " ".join(sorted(out))


def ckey(settings):
    return hashlib.sha1(canon(settings).encode()).hexdigest()[:10]


def block_indices(b):
    return list(range(b * block, min(args.games, (b + 1) * block)))


def cell_path(arm, settings, n, opp, b):
    return os.path.join(args.dir, arm, f"{ckey(settings)}-{deal_set}-n{n}-{opp}-b{b}x{block}.jsonl")


RUN_KEYS = {"n", "set", "games", "threads", "opp", "out", "only"}


def valid_cell(path, settings, n, opp, idx):
    """Is `path` a finished arena file for exactly this cell?"""
    try:
        cfg, g = load(path)
    except (SystemExit, ValueError, KeyError, json.JSONDecodeError):
        return False
    if cfg.get("set") != deal_set or cfg.get("n") != n or cfg.get("opp") != opp.replace("+", ","):
        return False
    if sorted(k[2] for k in g) != idx:
        return False
    toks = [t for t in shlex.split(cfg.get("cmdline", ""))[2:] if t.partition("=")[0] not in RUN_KEYS]
    return sorted(toks) == sorted(shlex.split(settings))


def run(arm, settings, n, opp, b):
    """Play (or reuse) one block of one cell; returns its games."""
    out = cell_path(arm, settings, n, opp, b)
    idx = block_indices(b)
    if os.path.exists(out):
        if valid_cell(out, settings, n, opp, idx):
            print(f"  reuse {out}", flush=True)
            return load(out)[1]
        os.replace(out, out + ".stale")
        print(f"  {out} does not match this cell: moved to .stale, playing again", flush=True)
    cmd = [args.sw7, "arena", f"n={n}", f"set={deal_set}", f"games={len(idx)}", f"threads={args.threads}",
           f"opp={opp.replace('+', ',')}", *shlex.split(settings), f"only={','.join(map(str, idx))}", f"out={out}"]
    print(f"  {' '.join(cmd[:7])} ... {settings} [block {b}: deals {idx[0]}..{idx[-1]}]", flush=True)
    t0 = time.time()
    with open(out[: -len(".jsonl")] + ".log", "w") as log:
        subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
    print(f"  done in {time.time() - t0:.0f} s", flush=True)
    if not valid_cell(out, settings, n, opp, idx):
        raise SystemExit(f"{out}: the arena run did not produce the expected deals")
    return load(out)[1]


def margin_ci(n, s, ss):
    if n < 2:
        return 0.0, [float("-inf"), float("inf")]
    mean = s / n
    var = max(0.0, (ss - n * mean * mean) / (n - 1))
    half = 1.96 * math.sqrt(var / n)
    return mean, [mean - half, mean + half]


def margin_test(n, s, ss):
    """Paired margin difference: (z, two-sided normal p)."""
    if n < 2:
        return 0.0, 1.0
    mean = s / n
    var = max(0.0, (ss - n * mean * mean) / (n - 1))
    if var == 0:
        return 0.0, 1.0
    z = mean / math.sqrt(var / n)
    return z, math.erfc(abs(z) / math.sqrt(2))


def rank_of(g):
    """The measured seat's finishing rank by score (1 = first; ties share the better rank)."""
    sc = g.get("scores")
    if not sc:
        return None
    return 1 + sum(1 for i, v in enumerate(sc) if i != g["seat"] and v > sc[g["seat"]])


def pct(xs, q):
    if not xs:
        return None
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(math.ceil(q * len(xs))) - 1)]


def paired(ga, gb, expect):
    """Arm (b) against baseline (a) on their shared deals; `expect` deals or an error."""
    keys = sorted(set(ga) & set(gb))
    if expect == 0:
        raise SystemExit("a cell with 0 deals: the arena wrote no games (check its .log)")
    if len(keys) != expect:
        raise SystemExit(f"paired {len(keys)} deals, expected {expect}: base and arm files do not cover the same deals")
    only_a = sum(1 for k in keys if ga[k]["win"] and not gb[k]["win"])
    only_b = sum(1 for k in keys if gb[k]["win"] and not ga[k]["win"])
    diffs = [gb[k]["margin"] - ga[k]["margin"] for k in keys]
    close_a = [ga[k].get("close_decisions") for k in keys]
    close_b = [gb[k].get("close_decisions") for k in keys]
    dec_a = [ga[k].get("tree_decisions") for k in keys]
    dec_b = [gb[k].get("tree_decisions") for k in keys]
    ms_a = sum(ga[k]["ms_total"] for k in keys) / max(1, sum(ga[k]["decisions"] for k in keys))
    ms_b = sum(gb[k]["ms_total"] for k in keys) / max(1, sum(gb[k]["decisions"] for k in keys))
    each_a = [x for k in keys for x in ga[k].get("ms", [])]
    each_b = [x for k in keys for x in gb[k].get("ms", [])]
    mean, ci = margin_ci(len(diffs), sum(diffs), sum(d * d for d in diffs))
    ra = [rank_of(ga[k]) for k in keys]
    rb = [rank_of(gb[k]) for k in keys]
    out = {"deals": len(keys), "base_wins": sum(ga[k]["win"] for k in keys),
           "arm_wins": sum(gb[k]["win"] for k in keys), "only_base": only_a, "only_arm": only_b,
           "discordant_rate": round((only_a + only_b) / max(1, len(keys)), 4),
           "sign_p": round(sign_test(only_a, only_b), 5), "margin_diff": round(mean, 3),
           "margin_ci": [round(ci[0], 3), round(ci[1], 3)], "ms_per_decision": [round(ms_a), round(ms_b)],
           "margin_n": len(diffs), "margin_sum": sum(diffs), "margin_sumsq": sum(d * d for d in diffs)}
    if None not in ra and None not in rb:
        out["rank_sum"] = [sum(ra), sum(rb)]
        out["mean_rank"] = [round(sum(ra) / len(keys), 3), round(sum(rb) / len(keys), 3)]
    tot_a = sum(ga[k]["ms_total"] for k in keys) / 1000
    tot_b = sum(gb[k]["ms_total"] for k in keys) / 1000
    out["sec_per_game"] = [round(tot_a / len(keys), 2), round(tot_b / len(keys), 2)]
    out["time_ratio"] = round(tot_b / tot_a, 3) if tot_a > 0 else None
    out["sec_total"] = [tot_a, tot_b]
    if each_a and each_b:
        out["ms_p50"] = [pct(each_a, 0.5), pct(each_b, 0.5)]
        out["ms_p95"] = [pct(each_a, 0.95), pct(each_b, 0.95)]
    if None not in close_a and None not in close_b and sum(dec_a) and sum(dec_b):
        out["close_share"] = [round(sum(close_a) / sum(dec_a), 4), round(sum(close_b) / sum(dec_b), 4)]
    out["pred"] = [pred_summary(ga, keys), pred_summary(gb, keys)]
    out["profile"] = [profile(ga, keys), profile(gb, keys)]
    return out


PART_NAMES = ["military", "coins", "wonder", "civilian", "commercial", "guilds", "science", "edifice"]


def profile(g, keys):
    """How the measured seat scores (arena "parts", seat order = "scores"): mean points by
    category, how often it commits to science (>= 30 / >= 48 science), how often it leaves
    Architect's own move, and the plan portfolio's picks. None for files without parts."""
    rows = [g[k] for k in keys if "parts" in g[k]]
    if not rows:
        return None
    mine = [r["parts"][r["seat"]] for r in rows]
    out = {"games": len(rows),
           "mean": {nm: round(sum(p[i] for p in mine) / len(mine), 2) for i, nm in enumerate(PART_NAMES)},
           "science_ge30": sum(p[6] >= 30 for p in mine), "science_ge48": sum(p[6] >= 48 for p in mine)}
    dec = sum(r["decisions"] for r in rows)
    if all("off_arch" in r for r in rows) and dec:
        out["off_arch_share"] = round(sum(r["off_arch"] for r in rows) / dec, 4)
    picks = [r["plan_picks"] for r in rows if "plan_picks" in r]
    if picks:
        out["plan_picks"] = [sum(p[i] for p in picks) for i in range(len(picks[0]))]
    return out


def pred_summary(g, keys):
    """The arena's prediction diagnostic pooled over deals: per opponent kind, turn-weighted
    means of [model, world, recall] (see arena.cpp, diag=)."""
    acc = {}
    for k in keys:
        for kind, (turns, model, world, recall) in g[k].get("pred", {}).items():
            a = acc.setdefault(kind, [0, 0.0, 0.0, 0.0])
            a[0] += turns
            a[1] += model * turns
            a[2] += world * turns
            a[3] += recall * turns
    return {kind: {"turns": t, "model": round(m / t, 4), "world": round(w / t, 4), "recall": round(r / t, 4)}
            for kind, (t, m, w, r) in acc.items() if t}


def zscore(ob, oa):
    """Signed z of the arm's lead in discordant deals (normal approximation)."""
    return (oa - ob) / math.sqrt(oa + ob) if oa + ob else 0.0


def holm(ps):
    """Holm step-down adjusted p-values, same order as `ps`."""
    m = len(ps)
    order = sorted(range(m), key=lambda i: ps[i])
    adj, run_max = [0.0] * m, 0.0
    for rank, i in enumerate(order):
        run_max = max(run_max, min(1.0, (m - rank) * ps[i]))
        adj[i] = run_max
    return adj


def read_evidence():
    rows = []
    if os.path.exists(evidence_path):
        with open(evidence_path) as f:
            rows = [json.loads(line) for line in f if line.strip()]
    return rows


def same_arm(e, ev):
    """Evidence rows of the same arm against the same baseline at the same sizes. Content keys
    when both rows have them; a legacy row (settings text only) matches on text and is flagged."""
    if sorted(e["sizes"]) != sorted(ev["sizes"]) or e.get("deals", 0) == 0:
        return False
    if sorted(e.get("primary") or e.get("opps", [])) != sorted(ev.get("primary") or ev.get("opps", [])):
        return False
    if e.get("arm_ckey") and ev.get("arm_ckey"):
        return e["arm_ckey"] == ev["arm_ckey"] and e.get("base_ckey") == ev.get("base_ckey")
    return e["arm_key"] == ev["arm_key"] and e["base_key"] == ev["base_key"]


def cumulative(rows):
    """Discovery (first set) vs confirmation (every later set) for one arm's evidence rows."""
    rows = sorted(rows, key=lambda r: r["finished"])
    disc = rows[0]["set"]
    later = [r for r in rows if r["set"] != disc]

    def pool(rs):
        ob, oa = sum(r["only_base"] for r in rs), sum(r["only_arm"] for r in rs)
        mean, ci = margin_ci(sum(r["margin_n"] for r in rs), sum(r["margin_sum"] for r in rs),
                             sum(r["margin_sumsq"] for r in rs))
        return {"sets": sorted({r["set"] for r in rs}), "deals": sum(r["deals"] for r in rs), "only_base": ob,
                "only_arm": oa, "sign_p": round(sign_test(ob, oa), 5), "margin_diff": round(mean, 3),
                "margin_ci": [round(ci[0], 3), round(ci[1], 3)]}

    out = {"discovery_set": disc, "all": pool(rows), "legacy_rows": sum(1 for r in rows if not r.get("arm_ckey"))}
    if later:
        c = pool(later)
        out["confirmation"] = c
        out["confirmed"] = c["sign_p"] < 0.05 and c["only_arm"] > c["only_base"]
    else:
        out["confirmed"] = False
    return out


def pool_cells(cells):
    ob, oa = sum(c["only_base"] for c in cells), sum(c["only_arm"] for c in cells)
    mn, ms, mss = (sum(c[k] for c in cells) for k in ("margin_n", "margin_sum", "margin_sumsq"))
    mean, ci = margin_ci(mn, ms, mss)
    deals = sum(c["deals"] for c in cells)
    ta = sum(c["sec_total"][0] for c in cells)
    tb = sum(c["sec_total"][1] for c in cells)
    return {"deals": deals, "sec_per_game": [round(ta / max(1, deals), 2), round(tb / max(1, deals), 2)],
            "time_ratio": round(tb / ta, 3) if ta > 0 else None, "base_wins": sum(c["base_wins"] for c in cells),
            "arm_wins": sum(c["arm_wins"] for c in cells), "only_base": ob, "only_arm": oa,
            "discordant_rate": round((ob + oa) / max(1, deals), 4), "sign_p": round(sign_test(ob, oa), 5),
            "z": round(zscore(ob, oa), 3), "margin_diff": round(mean, 3),
            "margin_ci": [round(ci[0], 3), round(ci[1], 3)], "margin_n": mn, "margin_sum": ms, "margin_sumsq": mss,
            "margin_z": round(margin_test(mn, ms, mss)[0], 3), "margin_p": round(margin_test(mn, ms, mss)[1], 5),
            **({"mean_rank": [round(sum(c["rank_sum"][0] for c in cells) / max(1, deals), 3),
                              round(sum(c["rank_sum"][1] for c in cells) / max(1, deals), 3)]}
               if all("rank_sum" in c for c in cells) else {})}


def stat(pl):
    """The decision statistic of a pooled result: (p, z), z > 0 = the arm ahead."""
    if args.decide == "margin":
        return pl["margin_p"], pl["margin_z"]
    return pl["sign_p"], pl["z"]


def same_games(ga, gb, keys):
    """Does the arm reproduce the baseline exactly on these deals (every seat's score)?"""
    return all(ga[k].get("scores") == gb[k].get("scores") and ga[k]["win"] == gb[k]["win"] for k in keys)


def judge_cells(cells):
    """Primary pooled (decides), guard pooled (protects)."""
    prim = [c for c in cells if c["opp"] in primary]
    guard = [c for c in cells if c["opp"] in guards]
    return pool_cells(prim), (pool_cells(guard) if guard else None)


def goal_rates(games_by_cell):
    """Per size: wins / deals against the primary opponents, with a Wilson interval."""
    out = {}
    for n in sizes:
        w = d = 0
        for o in primary:
            g = games_by_cell.get((n, o), {})
            w += sum(x["win"] for x in g.values())
            d += len(g)
        if d:
            lo, hi = wilson(w, d)
            out[n] = {"wins": w, "deals": d, "rate": round(w / d, 4), "ci": [round(lo, 4), round(hi, 4)]}
    return out


def fmt_goal(r):
    return ", ".join(f"{n}p {v['wins']}/{v['deals']} = {100 * v['rate']:.1f}% "
                     f"[{100 * v['ci'][0]:.1f}-{100 * v['ci'][1]:.1f}]" for n, v in r.items())


def provenance():
    """The binary's content hash and what the arena's config lines say about the source."""
    out = {"sw7": args.sw7, "sw7_sha1": content_hash(args.sw7) if os.path.exists(args.sw7) else None}
    for root, _, files in os.walk(os.path.join(args.dir, "base")):
        for fn in sorted(files):
            if fn.endswith(".jsonl") and deal_set in fn:
                try:
                    cfg, _ = load(os.path.join(root, fn))
                except (SystemExit, ValueError, KeyError, json.JSONDecodeError):
                    continue
                out.update({k: cfg.get(k) for k in ("src_hash", "git", "git_tree")})
                return out
    return out


# ---------------------------------------------------------------- plan
base_ck = ckey(args.base)
all_arms = []  # dicts: name, settings, control, skipped
seen_ck = {base_ck: "the baseline"}
for name, settings in arms + controls:
    ck = ckey(settings)
    a = {"arm": name, "settings": settings, "ckey": ck, "control": name.startswith("aa") and (name, settings) in controls,
         "skipped": None}
    if ck in seen_ck:
        a["skipped"] = f"identical to {seen_ck[ck]}"
        print(f"{name}: SKIPPED — identical to {seen_ck[ck]} (content key {ck})", flush=True)
    else:
        seen_ck[ck] = name
    all_arms.append(a)
for a in all_arms:
    os.makedirs(os.path.join(args.dir, a["arm"]), exist_ok=True)
os.makedirs(os.path.join(args.dir, "base"), exist_ok=True)

t_start = time.time()
base_games = {c: {} for c in cells_spec}
arm_games = {a["arm"]: {c: {} for c in cells_spec} for a in all_arms}
active = [a for a in all_arms if not a["skipped"]]
for a in active:
    a["stopped"] = None
    a["looks"] = 0
    a["identical"] = set()

for b in range(looks):
    playing = [a for a in active if a["stopped"] is None and (not a["control"] or b == 0)]
    if not playing:
        break
    print(f"== look {b + 1}/{looks}: deals {block_indices(b)[0]}..{block_indices(b)[-1]} per cell; "
          f"arms {', '.join(a['arm'] for a in playing)}", flush=True)
    for n, opp in cells_spec:
        print(f"base n={n} opp={opp}", flush=True)
        base_games[(n, opp)].update(run("base", args.base, n, opp, b))
    for a in playing:
        for n, opp in cells_spec:
            if (n, opp) in a["identical"]:
                bg = {k: v for k, v in base_games[(n, opp)].items() if k[2] in set(block_indices(b))}
                arm_games[a["arm"]][(n, opp)].update(bg)
                print(f"arm {a['arm']} n={n} opp={opp}: identical to base since block 0, not played", flush=True)
                continue
            print(f"arm {a['arm']} n={n} opp={opp}", flush=True)
            got = run(a["arm"], a["settings"], n, opp, b)
            arm_games[a["arm"]][(n, opp)].update(got)
            if b == 0 and len(got) >= args.same_min and same_games(base_games[(n, opp)], got, list(got)):
                a["identical"].add((n, opp))
                print(f"  n={n} {opp}: all {len(got)} deals reproduce the baseline exactly", flush=True)
        a["looks"] = b + 1
        cells = []
        for n, opp in cells_spec:
            c = paired(base_games[(n, opp)], arm_games[a["arm"]][(n, opp)], len(arm_games[a["arm"]][(n, opp)]))
            c.update({"n": n, "opp": opp, "identical": (n, opp) in a["identical"],
                      "role": "primary" if opp in primary else "guard"})
            cells.append(c)
        a["cells"] = cells
        a["pooled"], a["guard"] = judge_cells(cells)
        a["all"] = pool_cells(cells)
        pl = a["pooled"]
        print(f"  {a['arm']} after {pl['deals']} deals: only base {pl['only_base']}, only arm {pl['only_arm']}, "
              f"p {pl['sign_p']}, z {pl['z']:+.2f}; margin {pl['margin_diff']:+.2f} (z {pl['margin_z']:+.2f})", flush=True)
        if not a["control"] and b < looks - 1 and all((n, o) in a["identical"] for n, o in cells_spec if o in primary):
            a["stopped"] = f"look {b + 1}: every primary cell reproduces the baseline exactly (no effect on the goal)"
            print(f"  {a['arm']} stops: {a['stopped']}", flush=True)
            continue
        if a["control"] or b == looks - 1 or args.no_stop:
            continue
        sp_, sz_ = stat(pl)
        if sp_ < INTERIM_P:
            a["stopped"] = f"look {b + 1}: {args.decide} p {sp_} < {INTERIM_P} ({'arm' if sz_ > 0 else 'base'} ahead)"
        elif (b == 0 and sz_ <= -1) or (b > 0 and sz_ <= 0):
            a["stopped"] = f"look {b + 1}: futility ({args.decide} z {sz_:+.2f})"
        if a["stopped"]:
            print(f"  {a['arm']} stops: {a['stopped']}", flush=True)

# ---------------------------------------------------------------- verdicts
ctrl = [a for a in active if a["control"]]
aa_floor = max((abs(stat(a["pooled"])[1]) for a in ctrl), default=None)
aa_source = f"{len(ctrl)} control(s) in this run" if ctrl else None
if aa_floor is None:
    old = [e for e in read_evidence() if e.get("control") and e.get("set") == deal_set
           and e.get("base_ckey") == base_ck and e.get("deals") and sorted(e["sizes"]) == sorted(sizes)
           and sorted(e.get("primary") or e.get("opps", [])) == sorted(primary)]
    if old:
        aa_floor = max(abs(margin_test(e["margin_n"], e["margin_sum"], e["margin_sumsq"])[0]
                           if args.decide == "margin" else zscore(e["only_base"], e["only_arm"])) for e in old)
        aa_source = f"{len(old)} earlier control(s) on {deal_set} ({', '.join(sorted({e['gate'] for e in old}))})"
if aa_floor is None:
    aa_source = "none: no controls on this set and baseline, PROMOTE impossible"
judged = [a for a in active if not a["control"]]
adj = holm([stat(a["pooled"])[0] for a in judged])
finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
for a, pa in zip(judged, adj):
    pl = a["pooled"]
    pl["sign_p_holm"] = round(pa, 5)
    sp_, sz_ = stat(pl)
    ahead = sz_ > 0
    wins_worse = pl["sign_p"] < 0.05 and pl["only_base"] > pl["only_arm"]
    worse = [c for c in a["cells"] if c["sign_p"] < 0.01 and c["only_base"] > c["only_arm"]]
    gd = a["guard"]
    guard_fail = gd is not None and gd["sign_p"] < 0.05 and gd["only_base"] > gd["only_arm"]
    if args.decide == "margin" and pl["margin_n"] and pl["margin_sumsq"] == 0:
        a["verdict"] = "NULL"
        a["why"] = f"every one of {pl['deals']} deals has the same margin as the baseline: identical play"
    elif args.decide == "margin" and ((sp_ < 0.05 and not ahead) or wins_worse or worse or guard_fail):
        a["verdict"] = "REJECT"
        a["why"] = (f"primary margin: baseline ahead (z {sz_:+.2f})" if sp_ < 0.05 and not ahead else
                    f"wins guard: baseline ahead, p {pl['sign_p']}" if wins_worse else
                    f"guard ({','.join(guards)}): baseline ahead, p {gd['sign_p']}" if guard_fail else
                    "wins worse at " + ", ".join(f"n={c['n']} {c['opp']}" for c in worse))
    elif args.decide == "margin":
        if aa_floor is None and pa < 0.05 and ahead:
            a["verdict"], a["why"] = "NULL", f"margin Holm p {pa:.4g}, but no A/A floor to beat ({aa_source})"
        elif pa < 0.05 and ahead and sz_ > aa_floor:
            a["verdict"] = "PROMOTE"
            a["why"] = (f"pooled margin {pl['margin_diff']:+.2f} [{pl['margin_ci'][0]:+.2f}, {pl['margin_ci'][1]:+.2f}], "
                        f"z {sz_:+.2f} (Holm p {pa:.4g}) beats the A/A floor {aa_floor:.2f}; wins "
                        f"{pl['only_base']}/{pl['only_arm']} (guard passed)")
        elif pa < 0.05 and ahead:
            a["verdict"], a["why"] = "NULL", f"margin Holm p {pa:.4g} but z {sz_:+.2f} does not beat the A/A floor {aa_floor:.2f}"
        else:
            a["verdict"], a["why"] = "NULL", f"no significant change in margin (Holm p {pa:.4g}, z {sz_:+.2f})"
    elif pl["only_base"] + pl["only_arm"] == 0:
        a["verdict"] = "NULL"
        a["why"] = (f"0 discordant deals in {pl['deals']}: every deal won or lost by both — the arm measured "
                    "nothing on wins (identical play, or a broken arm: check its logs)")
        print(f"WARNING: {a['arm']}: 0 discordant deals", flush=True)
    elif (pl["sign_p"] < 0.05 and pl["only_base"] > pl["only_arm"]) or worse or guard_fail:
        a["verdict"] = "REJECT"
        a["why"] = ("primary: baseline ahead" if pl["only_base"] > pl["only_arm"] and pl["sign_p"] < 0.05 else
                    f"guard ({','.join(guards)}): baseline ahead, p {gd['sign_p']}" if guard_fail else
                    "worse at " + ", ".join(f"n={c['n']} {c['opp']}" for c in worse))
    elif aa_floor is None and pa < 0.05 and pl["only_arm"] > pl["only_base"]:
        a["verdict"] = "NULL"
        a["why"] = f"Holm p {pa:.4g}, but no A/A floor to beat ({aa_source})"
    elif pa < 0.05 and pl["only_arm"] > pl["only_base"] and pl["z"] > aa_floor:
        a["verdict"] = "PROMOTE"
        a["why"] = (f"pooled wins: only arm {pl['only_arm']} vs only base {pl['only_base']} (Holm p {pa:.4g}); "
                    f"z {pl['z']:+.2f} beats the A/A floor {aa_floor:.2f}")
    elif pa < 0.05 and pl["only_arm"] > pl["only_base"]:
        a["verdict"] = "NULL"
        a["why"] = f"Holm p {pa:.4g} but z {pl['z']:+.2f} does not beat the A/A floor {aa_floor:.2f}"
    else:
        a["verdict"] = "NULL"
        a["why"] = f"no significant change in wins (Holm p {pa:.4g})"
    if a["stopped"]:
        a["why"] += f"; stopped at {a['stopped']}"
for a in ctrl:
    pl = a["pooled"]
    pl["sign_p_holm"] = pl["sign_p"]
    a["verdict"] = "CONTROL"
    a["why"] = (f"A/A: only base {pl['only_base']}, only arm {pl['only_arm']}, z {pl['z']:+.2f}; "
                f"margin z {pl['margin_z']:+.2f}")

# Latency: only for arms about to be promoted.
if args.latency_budget > 0:
    for a in judged:
        if a["verdict"] != "PROMOTE":
            continue
        n, opp = max(sizes), opps[0]
        out = os.path.join(args.dir, a["arm"], f"{a['ckey']}-latency-n{n}-{opp}.jsonl")
        cmd = [args.sw7, "arena", f"n={n}", f"set={deal_set}-lat", f"games={args.latency_games}", "threads=1",
               f"opp={opp.replace('+', ',')}", *shlex.split(a["settings"]), f"out={out}"]
        print("latency: " + " ".join(cmd), flush=True)
        with open(out[: -len(".jsonl")] + ".log", "w") as log:
            subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
        ms = [x for g in load(out)[1].values() for x in g.get("ms", [])]
        a["latency"] = {"n": n, "opp": opp, "games": args.latency_games, "p50": pct(ms, 0.5), "p95": pct(ms, 0.95),
                        "max": max(ms) if ms else None, "budget": args.latency_budget}
        if a["latency"]["p95"] is not None and a["latency"]["p95"] > args.latency_budget:
            a["verdict"] = "REJECT (latency)"
            a["why"] += f"; p95 {a['latency']['p95']} ms > budget {args.latency_budget:.0f} ms alone at n={n}"

# ---------------------------------------------------------------- evidence, reports
goal = {"base": goal_rates(base_games)}
for a in judged + ctrl:
    goal[a["arm"]] = goal_rates(arm_games[a["arm"]])
prov = provenance()
for a in judged + ctrl:
    pl = a["pooled"]
    ev = {"finished": finished, "gate": args.name, "arm": a["arm"], "arm_key": key(a["settings"]),
          "base_key": key(args.base), "arm_ckey": a["ckey"], "base_ckey": base_ck, "arm_canon": canon(a["settings"]),
          "settings": a["settings"], "base": args.base, "set": deal_set, "sizes": sizes, "opps": opps,
          "games": args.games, "block": block, "looks": a["looks"], "stopped": a["stopped"], "control": a["control"],
          "primary": primary, "identical_cells": sorted(f"n{n}-{o}" for n, o in a["identical"]),
          "verdict": a["verdict"], "decide": args.decide,
          **{k: pl[k] for k in ("deals", "only_base", "only_arm", "sign_p", "margin_n", "margin_sum", "margin_sumsq")}}
    with open(evidence_path, "a") as f:
        f.write(json.dumps(ev) + "\n")
    mine = [e for e in read_evidence() if same_arm(e, ev)]
    a["evidence"] = cumulative(mine)
    if a["verdict"] == "PROMOTE" and not a["evidence"]["confirmed"]:
        a["verdict"] = "PROMOTE (provisional)"
        a["why"] += "; not yet confirmed on a later set"
    for c in a["cells"]:
        for k in ("margin_n", "margin_sum", "margin_sumsq", "sec_total"):
            c.pop(k, None)
    for k in ("margin_n", "margin_sum", "margin_sumsq"):
        pl.pop(k, None)
    out = {"name": a["arm"], "family": args.name if args.add else None, "verdict": a["verdict"], "why": a["why"],
           "arm": a["settings"], "arm_canon": canon(a["settings"]), "base": args.base, "set": deal_set,
           "sizes": sizes, "opps": opps, "games": args.games, "block": block, "looks": a["looks"],
           "stopped": a["stopped"], "aa_floor": aa_floor, "aa_source": aa_source, "primary": primary,
           "guards": guards, "guard": a.get("guard"), "all_cells": a.get("all"), "goal": goal.get(a["arm"]),
           "goal_base": goal["base"], "provenance": prov, "cells": a["cells"], "pooled": pl,
           "evidence": a["evidence"], "latency": a.get("latency"), "note": args.note, "warnings": gate_warnings, "finished": finished,
           "hours": round((time.time() - t_start) / 3600, 2), "sw7": args.sw7, "arms_in_family": len(judged)}
    with open(os.path.join(args.dir, a["arm"], "gate.json"), "w") as f:
        json.dump(out, f, indent=1)

floor_txt = "n/a" if aa_floor is None else f"{aa_floor:.2f}"
print(f"A/A floor |z| {floor_txt} from {aa_source}")
print(f"decision: primary {','.join(primary)}" + (f"; guards {','.join(guards)}" if guards else ""))
for name, r in goal.items():
    print(f"goal vs {'+'.join(primary)}: {name}: {fmt_goal(r)}")
for a in judged + ctrl:
    pl, e = a["pooled"], a["evidence"]
    print(f"{a['arm']}: {a['verdict']}: {a['why']}")
    print(f"  pooled over {pl['deals']} deals ({a['looks']} look(s)): base {pl['base_wins']}, arm {pl['arm_wins']}; "
          f"only base {pl['only_base']}, only arm {pl['only_arm']}, p {pl['sign_p']} (Holm {pl['sign_p_holm']}), "
          f"z {pl['z']:+.2f}; discordant {pl['discordant_rate']:.0%}; margin {pl['margin_diff']:+.2f} "
          f"[{pl['margin_ci'][0]:+.2f}, {pl['margin_ci'][1]:+.2f}] (z {pl['margin_z']:+.2f})"
          + (f"; mean rank {pl['mean_rank'][0]} -> {pl['mean_rank'][1]}" if "mean_rank" in pl else "")
          + f"; s/game {pl['sec_per_game'][0]} -> "
          f"{pl['sec_per_game'][1]} (time x{pl['time_ratio']})")
    for c in a["cells"]:
        lat = f"; p95 ms {c['ms_p95'][0]} -> {c['ms_p95'][1]}" if "ms_p95" in c else ""
        print(f"    n={c['n']} {c['opp']}: base {c['base_wins']} / arm {c['arm_wins']} of {c['deals']}; only base "
              f"{c['only_base']}, only arm {c['only_arm']}, p {c['sign_p']}; margin {c['margin_diff']:+.2f} "
              f"[{c['margin_ci'][0]:+.2f}, {c['margin_ci'][1]:+.2f}]"
              + (f"; rank {c['mean_rank'][0]} -> {c['mean_rank'][1]}" if "mean_rank" in c else "") + lat)
    if "confirmation" in e:
        c = e["confirmation"]
        print(f"  confirmation sets {c['sets']}: only base {c['only_base']}, only arm {c['only_arm']}, "
              f"p {c['sign_p']} -> {'CONFIRMED' if e['confirmed'] else 'not confirmed'}"
              + (f" ({e['legacy_rows']} legacy row(s) matched by settings text)" if e["legacy_rows"] else ""))
for a in all_arms:
    if a["skipped"]:
        print(f"{a['arm']}: SKIPPED: {a['skipped']}")
# The baseline's prediction diagnostic, per cell (the same for every arm's pairing).
for n, opp in cells_spec:
    ps = pred_summary(base_games[(n, opp)], list(base_games[(n, opp)]))
    if ps:
        print(f"prediction (base) n={n} {opp}: " + "; ".join(
            f"{k}: model {v['model']:.3f} world {v['world']:.3f} recall {v['recall']:.3f}" for k, v in ps.items()))

if args.add:
    with open(os.path.join(args.dir, f"{args.name}.family.json"), "w") as f:
        json.dump({"family": args.name, "set": deal_set, "base": args.base, "base_ckey": base_ck,
                   "finished": finished, "block": block, "aa_floor": aa_floor, "aa_source": aa_source,
                   "primary": primary, "guards": guards, "goal": goal, "provenance": prov,
                   "arms": [{"arm": a["arm"], "verdict": a.get("verdict", "SKIPPED"), "skipped": a["skipped"],
                             "pooled": a.get("pooled")} for a in all_arms]}, f, indent=1)

if args.changelog:
    os.makedirs(os.path.dirname(args.changelog) or ".", exist_ok=True)
    title = ", ".join(f"{a['arm']} {a.get('verdict', 'SKIPPED')}" for a in all_arms if not a["control"])
    lines = [f"## {finished} gate {args.name}: {title}", "", f"**Note:** {args.note or '-'}", "",
             f"- base: `{args.base}`", f"- deals: set {deal_set}, up to {args.games} per cell in blocks of {block}, "
             f"sizes {args.sizes}, opponents {args.opps}; decision on {args.decide} (Holm across {len(judged)} arm(s)); "
             f"A/A floor |z| {floor_txt} from {aa_source}"
             + (f"; primary {','.join(primary)}, guards {','.join(guards)}" if guards else ""),
             f"- provenance: sw7 sha1 {prov.get('sw7_sha1')}, src_hash {prov.get('src_hash')}, git {prov.get('git')} "
             f"({prov.get('git_tree')})"]
    lines += [f"- goal vs {'+'.join(primary)}: **{name}** {fmt_goal(r)}" for name, r in goal.items()]
    for a in all_arms:
        if a["skipped"]:
            lines.append(f"- **{a['arm']}** `{a['settings']}`: SKIPPED — {a['skipped']}")
            continue
        pl = a["pooled"]
        lines.append(f"- **{a['arm']}** `{a['settings']}`: {a['verdict']} — base {pl['base_wins']} / arm "
                     f"{pl['arm_wins']} of {pl['deals']}; only base {pl['only_base']}, only arm {pl['only_arm']}, "
                     f"p {pl['sign_p']}, z {pl['z']:+.2f}; margin {pl['margin_diff']:+.2f} "
                     f"[{pl['margin_ci'][0]:+.2f}, {pl['margin_ci'][1]:+.2f}] (z {pl['margin_z']:+.2f}); "
                     f"Holm {pl['sign_p_holm']} on {args.decide}; discordant "
                     f"{pl['discordant_rate']:.0%}; time x{pl['time_ratio']} ({pl['sec_per_game'][0]} -> "
                     f"{pl['sec_per_game'][1]} s/game)" + (f"; stopped {a['stopped']}" if a["stopped"] else ""))
        for c in a["cells"]:
            lines.append(f"  - n={c['n']} {c['opp']}: base {c['base_wins']} / arm {c['arm_wins']} of {c['deals']}; "
                         f"p {c['sign_p']}; ms/decision {c['ms_per_decision'][0]} -> {c['ms_per_decision'][1]}"
                         + (" (identical to base: later blocks not played)" if c.get("identical") else "")
                         + (" [guard]" if c.get("role") == "guard" else ""))
        if "confirmation" in a["evidence"]:
            c = a["evidence"]["confirmation"]
            lines.append(f"  - confirmation {c['sets']}: only base {c['only_base']}, only arm {c['only_arm']}, "
                         f"p {c['sign_p']}")
    old = open(args.changelog).read() if os.path.exists(args.changelog) else "# Self-play rounds and gates (newest first)\n\n"
    head, _, rest = old.partition("\n\n")
    with open(args.changelog, "w") as f:
        f.write(head + "\n\n" + "\n".join(lines) + "\n\n" + rest)
