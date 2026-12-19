#!/usr/bin/env python3
"""The strength ladder: is each AI stronger than the one below it, at every table size?

  ladder.py NAME --sw7 BIN --policy rl/run1/gen052.policy.bin [--sizes 3,4,5,6,7]
            [--games-cheap 2048] [--games-strat 512] [--threads 12] [--set TR] [--dir ladder]
            [--phase cheap|strat|all] [--report-only]

Players: arch (Architect), tuned (CMA-ES tuned Architect), rl (the learned policy, policy=),
strat (Strategist, the live settings). Everyone chooses a wonder side (sides=choose).

"X is stronger than Y at n seats" is measured by substitution in a field of Y: the same deals of
one seed set are played twice, once with X in the measured seat and once with Y in it, the other
n-1 seats being Y both times (so the Y baseline is fair share). X stronger = X's seat wins more
often, paired deal by deal (exact sign test on the discordant deals), with Holm correction over
every test in the run. Mean finishing rank and the paired margin are reported beside it.

For the bot pairs the reverse substitution is also run (one Y in a field of X does worse than X
in that seat): cheap, and it rules out an edge that exists only against one field. Strategist's
reverse cell (a field of n-1 Strategists) is too expensive and is not run.

Cells are cached in <dir>/<me>-in-<field>-n<n>-<hash>.jsonl; a finished file is never re-run.
"""
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
import time
from fractions import Fraction

LIVE = "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"

p = argparse.ArgumentParser()
p.add_argument("name")
p.add_argument("--sw7", required=True)
p.add_argument("--policy", required=True)
p.add_argument("--sizes", default="3,4,5,6,7")
p.add_argument("--games-cheap", type=int, default=2048)
p.add_argument("--games-strat", type=int, default=512)
p.add_argument("--threads", type=int, default=12)
p.add_argument("--set", default="TR")
p.add_argument("--dir", default="ladder")
p.add_argument("--phase", default="all", choices=["cheap", "strat", "all"])
p.add_argument("--report-only", action="store_true")
args = p.parse_args()
sizes = [int(x) for x in args.sizes.split(",")]
P = args.policy

ME = {"arch": "me=arch", "tuned": "me=tuned", "rl": f"me=rlpol policy={P}", "strat": LIVE}
FIELD = {"arch": "opp=arch", "tuned": "opp=tuned", "rl": f"opp=rlpol opp.policy={P}"}
NAMES = {"arch": "Architect", "tuned": "Tuned Architect", "rl": "Learned AI", "strat": "Strategist"}

# (stronger X, weaker Y, run the reverse substitution too)
TESTS = [("tuned", "arch", True), ("rl", "tuned", True), ("strat", "rl", False), ("rl", "arch", True)]
ADJACENT = {("tuned", "arch"), ("rl", "tuned"), ("strat", "rl")}


def cell_cmd(me, field, n):
    games = args.games_strat if me == "strat" else args.games_cheap
    settings = f"{ME[me]} {FIELD[field]} sides=choose diag=0"
    h = hashlib.sha1(f"{args.sw7}|{settings}|{args.set}|{games}".encode()).hexdigest()[:8]
    out = os.path.join(args.dir, f"{me}-in-{field}-n{n}-{h}.jsonl")
    cmd = [args.sw7, "arena", f"n={n}", f"set={args.set}", f"games={games}", f"threads={args.threads}",
           *settings.split(), f"out={out}"]
    return out, cmd


def finished(path):
    if not os.path.exists(path):
        return False
    with open(path) as f:
        for line in f:
            if '"type":"summary"' in line:
                return True
    return False


def cells_needed():
    need = []
    for x, y, rev in TESTS:
        for n in sizes:
            pairs = [(x, y), (y, y)]
            if rev:
                pairs += [(y, x), (x, x)]
            for me, field in pairs:
                if (me, field, n) not in need:
                    need.append((me, field, n))
    return need


def run():
    os.makedirs(args.dir, exist_ok=True)
    todo = [c for c in cells_needed() if (c[0] == "strat") == (args.phase == "strat") or args.phase == "all"]
    todo.sort(key=lambda c: (c[0] == "strat", c[2]))  # cheap first, small tables first
    for me, field, n in todo:
        out, cmd = cell_cmd(me, field, n)
        if finished(out):
            continue
        print(f"{me} in a field of {field}, n={n}: {' '.join(cmd)}", flush=True)
        t = time.time()
        r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if r.returncode != 0:
            print(f"  FAILED ({r.returncode}): {r.stderr.strip()[-400:]}", flush=True)
            sys.exit(1)
        print(f"  done in {time.time() - t:.0f} s", flush=True)


def load(path):
    rows = {}
    if not os.path.exists(path):
        return rows
    with open(path) as f:
        for line in f:
            if '"type":"game"' in line:
                g = json.loads(line)
                sc = g["scores"]
                g["rank"] = 1 + sum(1 for i, v in enumerate(sc) if i != g["seat"] and v > sc[g["seat"]])
                rows[g["index"]] = g
    return rows


def sign_p(a, b):
    m = a + b
    if m == 0:
        return 1.0
    k = min(a, b)
    tail = Fraction(sum(math.comb(m, i) for i in range(k + 1)), 2 ** m)
    return min(1.0, float(2 * tail))


def compare(strong_cell, base_cell):
    """strong_cell vs base_cell, paired by deal: positive = strong_cell's seat did better."""
    A, B = load(strong_cell), load(base_cell)
    idx = sorted(set(A) & set(B))
    if not idx:
        return None
    a = sum(1 for i in idx if A[i]["win"] and not B[i]["win"])
    b = sum(1 for i in idx if B[i]["win"] and not A[i]["win"])
    d = [A[i]["margin"] - B[i]["margin"] for i in idx]
    m = len(d)
    mean = sum(d) / m
    var = sum((x - mean) ** 2 for x in d) / max(1, m - 1)
    mz = mean / math.sqrt(var / m) if var > 0 else 0.0
    return {
        "deals": m,
        "win_strong": sum(A[i]["win"] for i in idx) / m,
        "win_base": sum(B[i]["win"] for i in idx) / m,
        "only_strong": a, "only_base": b, "p": sign_p(a, b),
        "rank_strong": sum(A[i]["rank"] for i in idx) / m,
        "rank_base": sum(B[i]["rank"] for i in idx) / m,
        "margin_diff": mean, "margin_z": mz,
    }


def holm(ps):
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    adj, run_max = [0.0] * len(ps), 0.0
    for r, i in enumerate(order):
        run_max = max(run_max, min(1.0, (len(ps) - r) * ps[i]))
        adj[i] = run_max
    return adj


def report():
    results = []
    for x, y, rev in TESTS:
        for n in sizes:
            fwd = compare(cell_cmd(x, y, n)[0], cell_cmd(y, y, n)[0])
            if fwd:
                results.append({"x": x, "y": y, "n": n, "dir": "forward", **fwd})
            if rev:
                # one Y among X does worse than one X among X: strong = the X seat
                r = compare(cell_cmd(x, x, n)[0], cell_cmd(y, x, n)[0])
                if r:
                    results.append({"x": x, "y": y, "n": n, "dir": "reverse", **r})
    adj = holm([r["p"] for r in results])
    for r, a in zip(results, adj):
        r["p_holm"] = a
        ahead = r["only_strong"] > r["only_base"]
        r["verdict"] = ("CONFIRMED" if a < 0.05 and ahead else
                        "WRONG WAY" if a < 0.05 else "unresolved")
    lines = [f"# Ladder {args.name} (set {args.set}, sides=choose, policy {P})", ""]
    for x, y, rev in TESTS:
        tag = "" if (x, y) in ADJACENT else " (non-adjacent check)"
        lines.append(f"## {NAMES[x]} > {NAMES[y]}?{tag}")
        lines.append("")
        lines.append("| n | test | deals | win: weaker → stronger | stronger only / weaker only | Holm p | "
                     "mean rank | margin Δ (z) | verdict |")
        lines.append("|---|---|---:|---|---|---:|---|---|---|")
        for r in results:
            if r["x"] != x or r["y"] != y:
                continue
            test = (f"1 {x} vs 1 {y} in {y} field" if r["dir"] == "forward"
                    else f"1 {x} vs 1 {y} in {x} field")
            lines.append(
                f"| {r['n']} | {test} | {r['deals']} | {100 * r['win_base']:.1f}% → {100 * r['win_strong']:.1f}% | "
                f"{r['only_strong']} / {r['only_base']} | {r['p_holm']:.2g} | "
                f"{r['rank_base']:.2f} → {r['rank_strong']:.2f} | {r['margin_diff']:+.2f} ({r['margin_z']:+.1f}) | "
                f"{r['verdict']} |")
        lines.append("")
    chain = all(any(r["x"] == x and r["y"] == y and r["n"] == n and r["dir"] == "forward" and
                    r["verdict"] == "CONFIRMED" for r in results)
                for (x, y) in ADJACENT for n in sizes)
    lines.append(f"**Chain Architect < Tuned < Learned < Strategist at every size: "
                 f"{'CONFIRMED' if chain else 'not (yet) confirmed'}** "
                 f"({len(results)} tests, Holm-corrected together)")
    text = "\n".join(lines)
    print(text)
    with open(os.path.join(args.dir, f"{args.name}.ladder.md"), "w") as f:
        f.write(text + "\n")
    with open(os.path.join(args.dir, f"{args.name}.ladder.json"), "w") as f:
        json.dump({"name": args.name, "set": args.set, "policy": P, "sizes": sizes, "sw7": args.sw7,
                   "results": results, "chain_confirmed": chain}, f, indent=1)


if not args.report_only:
    run()
report()
