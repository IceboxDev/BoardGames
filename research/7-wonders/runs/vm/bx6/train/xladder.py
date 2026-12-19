#!/usr/bin/env python3
"""The expansion ladder gate's table: is X stronger than Y in each setup and table size?

  xladder.py DIR PAIR [PAIR ...]          e.g.  xladder.py gate scholar-in-mason oracle-in-scholar

Reads DIR/<PAIR>-<setup>-<n>p.jsonl (rows of `sw7 xoracle bench`, me=X field=Y: per deal the
game with X in the rotating measured seat and Y elsewhere, against the same deal with Y
everywhere). As bench/ladder.py: X stronger = X's seat wins more often, paired deal by deal —
exact one-sided sign test on the discordant deals — with Holm correction over the 15 cells of
each pair. Beside it: X's win share and the field's at the same seat, the paired difference and
the paired margin (own score minus best other), 95 % normal intervals.
"""
import json
import math
import os
import sys

SETUPS = ["leaders", "cities", "armada", "all", "all+edifice"]
SIZES = [3, 5, 7]


def sign_p(up, down):
    """One-sided exact sign test: P(X >= up | up+down discordant deals, p = 1/2)."""
    k = up + down
    if k == 0:
        return 1.0
    return sum(math.comb(k, i) for i in range(up, k + 1)) / 2**k


def mean_ci(xs):
    n = len(xs)
    if n < 2:
        return (xs[0] if xs else 0.0), 0.0
    m = sum(xs) / n
    v = sum((x - m) ** 2 for x in xs) / (n - 1)
    return m, 1.96 * math.sqrt(v / n)


def load(path):
    rows = {}
    if os.path.exists(path):
        with open(path) as f:
            for line in f:
                line = line.strip()
                if line.startswith("{"):
                    r = json.loads(line)
                    rows[r["d"]] = r
    return list(rows.values())


def table(d, pair):
    cells = []
    for s in SETUPS:
        for n in SIZES:
            rows = load(os.path.join(d, f"{pair}-{s}-{n}p.jsonl"))
            if not rows:
                cells.append(dict(setup=s, n=n, k=0))
                continue
            up = sum(1 for r in rows if r["win"] > r["bwin"])
            down = sum(1 for r in rows if r["win"] < r["bwin"])
            w, wci = mean_ci([r["win"] for r in rows])
            b, _ = mean_ci([r["bwin"] for r in rows])
            dw, dwci = mean_ci([r["win"] - r["bwin"] for r in rows])
            dm, dmci = mean_ci([r["margin"] - r["bmargin"] for r in rows])
            maxs = max((r.get("maxs", 0) for r in rows), default=0)
            cells.append(dict(setup=s, n=n, k=len(rows), up=up, down=down, p=sign_p(up, down), w=w, wci=wci, b=b,
                              dw=dw, dwci=dwci, dm=dm, dmci=dmci, maxs=maxs))
    # Holm over the cells that have data.
    have = sorted([c for c in cells if c["k"]], key=lambda c: c["p"])
    m = len(have)
    running = 0.0
    for i, c in enumerate(have):
        running = max(running, min(1.0, (m - i) * c["p"]))
        c["holm"] = running
    me, field = pair.split("-in-")
    out = [f"## {me} in a field of {field}  (substitution, paired by deal; Holm over {m} cells)", "",
           "| setup | n | deals | win (95% CI) | field win | Δwin pts (95% CI) | Δmargin (95% CI) | up/down | p | Holm p | verdict |",
           "|---|---|---|---|---|---|---|---|---|---|---|"]
    for c in cells:
        if not c["k"]:
            out.append(f"| {c['setup']} | {c['n']} | 0 | | | | | | | | pending |")
            continue
        verdict = "CONFIRMED" if c["holm"] < 0.05 and c["dw"] > 0 else "NOT"
        out.append(
            f"| {c['setup']} | {c['n']} | {c['k']} | {100*c['w']:.1f}% ±{100*c['wci']:.1f} | {100*c['b']:.1f}% | "
            f"{100*c['dw']:+.1f} ±{100*c['dwci']:.1f} | {c['dm']:+.2f} ±{c['dmci']:.2f} | {c['up']}/{c['down']} | "
            f"{c['p']:.2g} | {c['holm']:.2g} | {verdict} |")
    return "\n".join(out)


if __name__ == "__main__":
    d = sys.argv[1]
    print("\n\n".join(table(d, p) for p in sys.argv[2:]))
