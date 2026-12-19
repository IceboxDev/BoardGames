#!/usr/bin/env python3
"""Paired comparison of BotC bench arms from data/games.jsonl.

usage: compare-arms.py <base-label> <label> [<label> …]
Per label: the latest timeout-free line per (players, seed). Prints the good win rate
(Wilson 95 %), Demon dead by end of day 1 / 2, Slayer kills, evil↔evil whispers, and,
against the base, the discordant seeds (exact two-sided sign test)."""
import json, math, sys
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data" / "games.jsonl"

def wilson(k, n, z=1.96):
    if n == 0: return (0, 1)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n)
    m = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - m) / d, (c + m) / d)

def sign_p(a, b):
    n = a + b
    if n == 0: return 1.0
    k = min(a, b)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n)

def load(label):
    out = {}
    for row in DATA.read_text().splitlines():
        if not row.strip(): continue
        l = json.loads(row)
        if l["label"] == label and l["reasons"]["timeout"] == 0 and l["winner"]:
            out[(l["players"], l["seed"])] = l
    return out

labels = sys.argv[1:]
runs = {lab: load(lab) for lab in labels}
base = runs[labels[0]]
for lab, r in runs.items():
    ls = list(r.values()); n = len(ls)
    g = sum(l["winner"] == "good" for l in ls)
    lo, hi = wilson(g, n)
    d1 = sum(bool(l.get("demonDeath")) and l["demonDeath"]["day"] <= 1 for l in ls)
    d2 = sum(bool(l.get("demonDeath")) and l["demonDeath"]["day"] <= 2 for l in ls)
    sl = sum(bool(l.get("demonDeath")) and l["demonDeath"]["cause"] == "slayer" for l in ls)
    ew = sum(l.get("evilPairWhispers", 0) for l in ls); w = sum(l.get("whispers", 0) for l in ls)
    cost = sum(l["costUsd"] for l in ls)
    line = (f"{lab:42s} n={n:2d} good {g:2d} ({100*g/max(1,n):3.0f} %, CI {100*lo:.0f}–{100*hi:.0f}) "
            f"evil {100*(n-g)/max(1,n):3.0f} % · D1 {d1} · D2 {d2} · slayer {sl} · e↔e {ew}/{w} · ${cost:.2f}")
    if lab != labels[0]:
        common = base.keys() & r.keys()
        a = sum(base[k]["winner"] == "good" and r[k]["winner"] == "evil" for k in common)
        b = sum(base[k]["winner"] == "evil" and r[k]["winner"] == "good" for k in common)
        line += f" · paired {len(common)}: evil gains {a}, loses {b}, p={sign_p(a, b):.2f}"
    print(line)
