#!/usr/bin/env python3
"""Compare `sw7 arena` runs: paired by deal, with the statistics to trust them.

usage: compare.py A.jsonl [B.jsonl]

One file: its summary (win rate with a 95% Wilson interval, margins, near
misses, timing, breakdowns). Two files: both summaries, the config diff, and the
paired comparison on the deals both played — wins only A / only B, an exact
two-sided sign test, and the mean paired margin difference with its 95%
interval. Deals pair on (set, n, index); deals from different sets never pair.
"""
import json
import math
import statistics
import sys
from collections import defaultdict


def load(path):
    config, games = None, {}
    with open(path) as f:
        for line in f:
            row = json.loads(line)
            if row["type"] == "config":
                config = row
            elif row["type"] == "game":
                games[(row["set"], row["n"], row["index"])] = row
    if config is None:
        raise SystemExit(f"{path}: no config line — not an arena file")
    return config, games


def wilson(k, n, z=1.96):
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return (centre - half, centre + half)


def sign_test(a, b):
    """Exact two-sided binomial test on discordant counts a vs b."""
    n, k = a + b, min(a, b)
    if n == 0:
        return 1.0
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2**n)


def describe(name, config, games):
    rows = list(games.values())
    n = len(rows)
    wins = sum(r["win"] for r in rows)
    lo, hi = wilson(wins, n)
    margins = [r["margin"] for r in rows]
    losses = [m for r, m in zip(rows, margins) if not r["win"]]
    per_dec = [r["ms_total"] / r["decisions"] / 1000 for r in rows if r["decisions"]]
    worst = max((r["ms_max"] for r in rows), default=0) / 1000
    print(f"{name}: {wins}/{n} wins = {100 * wins / max(n, 1):.1f}% (95% CI {100 * lo:.1f}-{100 * hi:.1f}%)")
    print(f"  config: me={config.get('me', 'strat')} n={config['n']} set={config['set']} opp={config['opp']} iters={config['iters']} "
          f"worlds={config['worlds']} fast={config['fast']} hybrid={config['hybrid']} infer={config['infer']} "
          f"peek={config['peek']} src={config['src_hash']} git={config['git']}/{config['git_tree']}")
    if config.get("peek"):
        print("  !! peek run: sees hidden cards — a ceiling, not fair strength")
    if margins:
        print(f"  margin: mean {statistics.mean(margins):+.1f}, median {statistics.median(margins):+.1f}; "
              f"losses {len(losses)}, of them within 3 points: {sum(1 for m in losses if m >= -3)}")
    if per_dec:
        per_dec.sort()
        print(f"  seconds per decision: median {per_dec[len(per_dec) // 2]:.2f}, "
              f"p95 {per_dec[int(0.95 * (len(per_dec) - 1))]:.2f}, worst single {worst:.1f}")
    by = defaultdict(lambda: [0, 0])
    for r in rows:
        by[("edifice", r["edifice"])][0] += r["win"]
        by[("edifice", r["edifice"])][1] += 1
        for o in set(r["opponents"]) - {"me"}:
            by[("faces", o)][0] += r["win"]
            by[("faces", o)][1] += 1
    parts = [f"{k[0]}={k[1]}: {a}/{b}" for k, (a, b) in sorted(by.items(), key=lambda kv: str(kv[0]))]
    print("  " + "; ".join(parts))
    fit = sum(r.get("infer_fit", 0) for r in rows)
    relaxed = sum(r.get("infer_relaxed", 0) for r in rows)
    if fit + relaxed:
        print(f"  inference: {fit} hands fit every observed pick, {relaxed} relaxed "
              f"({100 * relaxed / (fit + relaxed):.1f}%)")


def config_diff(ca, cb):
    skip = {"type", "started", "cmdline"}
    keys = sorted((set(ca) | set(cb)) - skip)
    diffs = [f"{k}: {ca.get(k)!r} -> {cb.get(k)!r}" for k in keys if ca.get(k) != cb.get(k)]
    print("config diff (A -> B): " + ("; ".join(diffs) if diffs else "none"))


def paired(ga, gb):
    keys = sorted(set(ga) & set(gb))
    if not keys:
        print("no shared deals — the runs used different seed sets or sizes; nothing pairs")
        return
    only_a = sum(1 for k in keys if ga[k]["win"] and not gb[k]["win"])
    only_b = sum(1 for k in keys if gb[k]["win"] and not ga[k]["win"])
    diffs = [gb[k]["margin"] - ga[k]["margin"] for k in keys]
    mean = statistics.mean(diffs)
    half = 1.96 * statistics.stdev(diffs) / math.sqrt(len(diffs)) if len(diffs) > 1 else float("nan")
    p = sign_test(only_a, only_b)
    print(f"paired on {len(keys)} deals: wins A {sum(ga[k]['win'] for k in keys)}, "
          f"B {sum(gb[k]['win'] for k in keys)}; only A {only_a}, only B {only_b}; sign test p = {p:.3f}")
    print(f"  margin B - A: {mean:+.2f} (95% CI {mean - half:+.2f} .. {mean + half:+.2f})")
    verdict = ("B better" if only_b > only_a else "A better") if p < 0.05 else "no significant difference"
    print(f"  verdict at p<0.05: {verdict}")
    flips = [k[2] for k in keys if ga[k]["win"] != gb[k]["win"]]
    if flips:
        print(f"  deals that flipped: {flips}")


def main():
    if len(sys.argv) not in (2, 3):
        raise SystemExit(__doc__)
    ca, ga = load(sys.argv[1])
    describe("A " + sys.argv[1], ca, ga)
    if len(sys.argv) == 3:
        cb, gb = load(sys.argv[2])
        describe("B " + sys.argv[2], cb, gb)
        config_diff(ca, cb)
        paired(ga, gb)


if __name__ == "__main__":
    main()
