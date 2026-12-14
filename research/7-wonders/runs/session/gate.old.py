#!/usr/bin/env python3
"""Promotion gate: candidate arms against the live baseline, paired, at several table sizes.

usage: gate.py NAME --arm "net=sp/x.value.bin ..."            one arm
       gate.py FAMILY --add a "iters=10000 ..." --add b "..."  several arms, judged together
               [--base "..."] [--sizes 3,5,7] [--opps arch,tuned] [--games 128] [--set NAME]
               [--threads 12] [--sw7 ./build/sw7] [--dir gate] [--changelog sp/CHANGELOG.md] [--note "..."]

- Every cell (size x opponent) plays every arm and the baseline on the same deals.
  The deal set defaults to "G-<NAME>", fresh for each gate (`--set` replays one).
  All baseline cells are played first (cached by settings, set, size, opponent,
  games), then each arm in turn.
- The decision is on WINS only — the goal is a win rate, and a margin interval
  promoted two arms (valR2, polP4) that did not replicate. Per arm, over all its
  cells pooled: exact sign test on the deals only one side won. With several
  arms in one call the p-values are Holm-adjusted across the arms.
    REJECT  the baseline wins significantly more pooled (p < 0.05), or some cell
            shows the baseline ahead at p < 0.01;
    PROMOTE (Holm-adjusted) pooled p < 0.05 with the arm ahead;
    NULL    otherwise.
  Margins are reported, never decisive.
- Evidence accumulates: every arm's pooled counts go to <dir>/evidence.jsonl,
  keyed by the arm's and the baseline's settings and the table sizes. The first set an arm is
  gated on is its DISCOVERY set (biased upward by the act of selecting it);
  only later sets CONFIRM. An arm is "confirmed" when the later sets, pooled,
  have it ahead at p < 0.05. A PROMOTE without confirmation is provisional:
  gate it again on a fresh set before changing anything live.
- An A/A arm (the baseline's settings plus `sseed=1`: same deals, different
  search luck) measures the noise floor: how many deals flip by chance. Its
  verdict should be NULL, and its discordance is the yardstick for the others.
- Writes <dir>/<arm>/gate.json per arm, <dir>/<NAME>.family.json for a batch,
  and one changelog entry at the top of the changelog.
"""
import argparse
import hashlib
import json
import math
import os
import shlex
import statistics
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import load, sign_test  # noqa: E402

LIVE = "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"

p = argparse.ArgumentParser()
p.add_argument("name")
p.add_argument("--arm", help="arena settings of the one candidate (named NAME)")
p.add_argument("--add", nargs=2, action="append", metavar=("ARM", "SETTINGS"), default=[],
               help="one candidate of a family (repeatable)")
p.add_argument("--base", default=LIVE, help=f"arena settings of the baseline (default: live, {LIVE})")
p.add_argument("--sizes", default="3,5,7")
p.add_argument("--opps", default="arch,tuned")
p.add_argument("--games", type=int, default=128)
p.add_argument("--set")
p.add_argument("--threads", type=int, default=12)
p.add_argument("--sw7", default="./build/sw7")
p.add_argument("--dir", default="gate")
p.add_argument("--changelog", default="sp/CHANGELOG.md")
p.add_argument("--note", default="")
args = p.parse_args()
if bool(args.arm) == bool(args.add):
    p.error("give either --arm (one candidate) or --add (several), not both and not neither")
arms = [(args.name, args.arm)] if args.arm else [(a, s) for a, s in args.add]
if len({a for a, _ in arms}) != len(arms):
    p.error("arm names must differ")

try:
    with open("/proc/self/oom_score_adj", "w") as f:
        f.write("1000")
    os.nice(15)
except OSError:
    pass

deal_set = args.set or f"G-{args.name}"
sizes = [int(x) for x in args.sizes.split(",")]
opps = args.opps.split(",")
cells_spec = [(n, o) for n in sizes for o in opps]
os.makedirs(os.path.join(args.dir, "base"), exist_ok=True)
for a, _ in arms:
    os.makedirs(os.path.join(args.dir, a), exist_ok=True)
evidence_path = os.path.join(args.dir, "evidence.jsonl")


def key(settings):
    return hashlib.sha1(" ".join(sorted(shlex.split(settings))).encode()).hexdigest()[:10]


def complete(path, games):
    if not os.path.exists(path):
        return False
    try:
        _, g = load(path)
    except (SystemExit, ValueError, KeyError):
        return False
    return len(g) >= games


def run(settings, n, opp, out):
    if complete(out, args.games):
        print(f"  reuse {out}", flush=True)
        return
    cmd = [args.sw7, "arena", f"n={n}", f"set={deal_set}", f"games={args.games}", f"threads={args.threads}",
           f"opp={opp}", *shlex.split(settings), f"out={out}"]
    print("  " + " ".join(cmd), flush=True)
    t0 = time.time()
    with open(out[: -len(".jsonl")] + ".log", "w") as log:
        subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
    print(f"  done in {time.time() - t0:.0f} s", flush=True)


def margin_ci(n, s, ss):
    if n < 2:
        return 0.0, [float("-inf"), float("inf")]
    mean = s / n
    var = max(0.0, (ss - n * mean * mean) / (n - 1))
    half = 1.96 * math.sqrt(var / n)
    return mean, [mean - half, mean + half]


def paired(ga, gb):
    """Arm (b) against baseline (a) on their shared deals."""
    keys = sorted(set(ga) & set(gb))
    only_a = sum(1 for k in keys if ga[k]["win"] and not gb[k]["win"])
    only_b = sum(1 for k in keys if gb[k]["win"] and not ga[k]["win"])
    diffs = [gb[k]["margin"] - ga[k]["margin"] for k in keys]
    close_a = [ga[k].get("close_decisions") for k in keys]
    close_b = [gb[k].get("close_decisions") for k in keys]
    dec_a = [ga[k].get("tree_decisions") for k in keys]
    dec_b = [gb[k].get("tree_decisions") for k in keys]
    ms_a = sum(ga[k]["ms_total"] for k in keys) / max(1, sum(ga[k]["decisions"] for k in keys))
    ms_b = sum(gb[k]["ms_total"] for k in keys) / max(1, sum(gb[k]["decisions"] for k in keys))
    mean, ci = margin_ci(len(diffs), sum(diffs), sum(d * d for d in diffs))
    out = {"deals": len(keys), "base_wins": sum(ga[k]["win"] for k in keys),
           "arm_wins": sum(gb[k]["win"] for k in keys), "only_base": only_a, "only_arm": only_b,
           "discordant_rate": round((only_a + only_b) / max(1, len(keys)), 4),
           "sign_p": round(sign_test(only_a, only_b), 5), "margin_diff": round(mean, 3),
           "margin_ci": [round(ci[0], 3), round(ci[1], 3)], "ms_per_decision": [round(ms_a), round(ms_b)],
           "margin_n": len(diffs), "margin_sum": sum(diffs), "margin_sumsq": sum(d * d for d in diffs)}
    if None not in close_a and None not in close_b and sum(dec_a) and sum(dec_b):
        out["close_share"] = [round(sum(close_a) / sum(dec_a), 4), round(sum(close_b) / sum(dec_b), 4)]
    return out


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
    out = {"discovery_set": disc, "all": pool(rows)}
    if later:
        c = pool(later)
        out["confirmation"] = c
        out["confirmed"] = c["sign_p"] < 0.05 and c["only_arm"] > c["only_base"]
    else:
        out["confirmed"] = False
    return out


t_start = time.time()
# Baseline first: every cell, so a batch's arms are all judged against one finished baseline.
base_paths = {}
for n, opp in cells_spec:
    print(f"base n={n} opp={opp}", flush=True)
    base_paths[(n, opp)] = os.path.join(args.dir, "base", f"{key(args.base)}-{deal_set}-n{n}-{opp}-{args.games}.jsonl")
    run(args.base, n, opp, base_paths[(n, opp)])

results = []
for arm, settings in arms:
    cells = []
    for n, opp in cells_spec:
        print(f"arm {arm} n={n} opp={opp}", flush=True)
        apath = os.path.join(args.dir, arm, f"arm-n{n}-{opp}.jsonl")
        run(settings, n, opp, apath)
        _, gb = load(base_paths[(n, opp)])
        _, ga = load(apath)
        c = paired(gb, ga)
        c.update({"n": n, "opp": opp, "base_file": base_paths[(n, opp)], "arm_file": apath})
        cells.append(c)
        print(f"  {arm} n={n} {opp}: base {c['base_wins']}, arm {c['arm_wins']} of {c['deals']}; only base "
              f"{c['only_base']}, only arm {c['only_arm']}, p {c['sign_p']}; discordant {c['discordant_rate']:.0%}; "
              f"margin {c['margin_diff']:+.2f} [{c['margin_ci'][0]:+.2f}, {c['margin_ci'][1]:+.2f}]; "
              f"ms/decision {c['ms_per_decision'][0]} -> {c['ms_per_decision'][1]}", flush=True)
    ob, oa = sum(c["only_base"] for c in cells), sum(c["only_arm"] for c in cells)
    mn, ms, mss = (sum(c[k] for c in cells) for k in ("margin_n", "margin_sum", "margin_sumsq"))
    mean, ci = margin_ci(mn, ms, mss)
    deals = sum(c["deals"] for c in cells)
    pooled = {"deals": deals, "base_wins": sum(c["base_wins"] for c in cells),
              "arm_wins": sum(c["arm_wins"] for c in cells), "only_base": ob, "only_arm": oa,
              "discordant_rate": round((ob + oa) / max(1, deals), 4), "sign_p": round(sign_test(ob, oa), 5),
              "margin_diff": round(mean, 3), "margin_ci": [round(ci[0], 3), round(ci[1], 3)],
              "margin_n": mn, "margin_sum": ms, "margin_sumsq": mss}
    results.append({"arm": arm, "settings": settings, "cells": cells, "pooled": pooled})

adj = holm([r["pooled"]["sign_p"] for r in results])
finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
for r, pa in zip(results, adj):
    pl = r["pooled"]
    pl["sign_p_holm"] = round(pa, 5)
    worse = [c for c in r["cells"] if c["sign_p"] < 0.01 and c["only_base"] > c["only_arm"]]
    if (pl["sign_p"] < 0.05 and pl["only_base"] > pl["only_arm"]) or worse:
        r["verdict"] = "REJECT"
        r["why"] = ("pooled baseline ahead" if pl["only_base"] > pl["only_arm"] and pl["sign_p"] < 0.05 else
                    "worse at " + ", ".join(f"n={c['n']} {c['opp']}" for c in worse))
    elif pa < 0.05 and pl["only_arm"] > pl["only_base"]:
        r["verdict"] = "PROMOTE"
        r["why"] = f"pooled wins: only arm {pl['only_arm']} vs only base {pl['only_base']} (Holm p {pa:.4g})"
    else:
        r["verdict"] = "NULL"
        r["why"] = f"no significant change in wins (Holm p {pa:.4g})"
    ev = {"finished": finished, "gate": args.name, "arm": r["arm"], "arm_key": key(r["settings"]),
          "base_key": key(args.base), "settings": r["settings"], "base": args.base, "set": deal_set,
          "sizes": sizes, "opps": opps, "games": args.games, "verdict": r["verdict"],
          **{k: pl[k] for k in ("deals", "only_base", "only_arm", "sign_p", "margin_n", "margin_sum", "margin_sumsq")}}
    with open(evidence_path, "a") as f:
        f.write(json.dumps(ev) + "\n")
    # Same arm, same baseline, same table sizes: a check at other sizes answers another question.
    mine = [e for e in read_evidence() if e["arm_key"] == ev["arm_key"] and e["base_key"] == ev["base_key"]
            and sorted(e["sizes"]) == sorted(sizes)]
    r["evidence"] = cumulative(mine)
    if r["verdict"] == "PROMOTE" and not r["evidence"]["confirmed"]:
        r["verdict"] = "PROMOTE (provisional)"
        r["why"] += "; not yet confirmed on a later set"
    for c in r["cells"]:
        for k in ("margin_n", "margin_sum", "margin_sumsq"):
            del c[k]
    for k in ("margin_n", "margin_sum", "margin_sumsq"):
        del pl[k]
    out = {"name": r["arm"], "family": args.name if args.add else None, "verdict": r["verdict"], "why": r["why"],
           "arm": r["settings"], "base": args.base, "set": deal_set, "sizes": sizes, "opps": opps,
           "games": args.games, "cells": r["cells"], "pooled": pl, "evidence": r["evidence"], "note": args.note,
           "finished": finished, "hours": round((time.time() - t_start) / 3600, 2), "sw7": args.sw7,
           "arms_in_family": len(results)}
    with open(os.path.join(args.dir, r["arm"], "gate.json"), "w") as f:
        json.dump(out, f, indent=1)
    e = r["evidence"]
    print(f"{r['arm']}: {r['verdict']}: {r['why']}")
    print(f"  pooled over {pl['deals']} deals: base {pl['base_wins']}, arm {pl['arm_wins']}; only base "
          f"{pl['only_base']}, only arm {pl['only_arm']}, p {pl['sign_p']} (Holm {pl['sign_p_holm']}); "
          f"discordant {pl['discordant_rate']:.0%}; margin {pl['margin_diff']:+.2f} "
          f"[{pl['margin_ci'][0]:+.2f}, {pl['margin_ci'][1]:+.2f}]")
    if "confirmation" in e:
        c = e["confirmation"]
        print(f"  confirmation sets {c['sets']}: only base {c['only_base']}, only arm {c['only_arm']}, "
              f"p {c['sign_p']} -> {'CONFIRMED' if e['confirmed'] else 'not confirmed'}")

if args.add:
    with open(os.path.join(args.dir, f"{args.name}.family.json"), "w") as f:
        json.dump({"family": args.name, "set": deal_set, "base": args.base, "finished": finished,
                   "arms": [{"arm": r["arm"], "verdict": r["verdict"], "pooled": r["pooled"]} for r in results]},
                  f, indent=1)

if args.changelog:
    os.makedirs(os.path.dirname(args.changelog) or ".", exist_ok=True)
    title = ", ".join(f"{r['arm']} {r['verdict']}" for r in results)
    lines = [f"## {finished} gate {args.name}: {title}", "", f"**Note:** {args.note or '-'}", "",
             f"- base: `{args.base}`", f"- deals: set {deal_set}, {args.games} per cell, sizes {args.sizes}, "
             f"opponents {args.opps}; decision on wins (Holm across {len(results)} arm(s))"]
    for r in results:
        pl = r["pooled"]
        lines.append(f"- **{r['arm']}** `{r['settings']}`: {r['verdict']} — base {pl['base_wins']} / arm "
                     f"{pl['arm_wins']} of {pl['deals']}; only base {pl['only_base']}, only arm {pl['only_arm']}, "
                     f"p {pl['sign_p']} (Holm {pl['sign_p_holm']}); discordant {pl['discordant_rate']:.0%}; margin "
                     f"{pl['margin_diff']:+.2f} [{pl['margin_ci'][0]:+.2f}, {pl['margin_ci'][1]:+.2f}]")
        for c in r["cells"]:
            lines.append(f"  - n={c['n']} {c['opp']}: base {c['base_wins']} / arm {c['arm_wins']}; p {c['sign_p']}; "
                         f"margin {c['margin_diff']:+.2f}; ms/decision {c['ms_per_decision'][0]} -> "
                         f"{c['ms_per_decision'][1]}")
        if "confirmation" in r["evidence"]:
            c = r["evidence"]["confirmation"]
            lines.append(f"  - confirmation {c['sets']}: only base {c['only_base']}, only arm {c['only_arm']}, "
                         f"p {c['sign_p']}")
    old = open(args.changelog).read() if os.path.exists(args.changelog) else "# Self-play rounds and gates (newest first)\n\n"
    head, _, rest = old.partition("\n\n")
    with open(args.changelog, "w") as f:
        f.write(head + "\n\n" + "\n".join(lines) + "\n\n" + rest)
