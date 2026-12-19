#!/usr/bin/env python3
"""Paired arm-vs-base comparison of xoracle bench rows (same deal = same seat and seed).
usage: cmp.py DIR [FROM_DEAL] [BASE_DIR]  (files <arm>-<field>-<setup>-<n>p.jsonl; base = 'base')
Per cell and pooled: deals, base/arm Oracle win %, wins up/down (exact two-sided sign
test), mean paired margin difference with a 95% t interval and two-sided p."""
import collections, glob, json, math, os, sys
from math import comb

def sign_p(up, down):
    n = up + down
    if n == 0: return 1.0
    k = min(up, down)
    return min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2 ** n)

def t_p(xs):
    n = len(xs)
    if n < 2: return 0.0, 0.0, 1.0
    m = sum(xs) / n
    v = sum((x - m) ** 2 for x in xs) / (n - 1)
    se = math.sqrt(v / n) if v > 0 else 1e-12
    z = m / se
    p = math.erfc(abs(z) / math.sqrt(2))  # normal approx (n >= 50)
    return m, 1.96 * se, p

d = sys.argv[1]
from_d = int(sys.argv[2]) if len(sys.argv) > 2 else 0
base_dir = sys.argv[3] if len(sys.argv) > 3 else None
rows = collections.defaultdict(dict)
for f in glob.glob(os.path.join(d, "*.jsonl")):
    arm, cell = os.path.basename(f)[:-6].split("-", 1)
    for l in open(f):
        if l.startswith("{") and l.rstrip().endswith("}"):
            r = json.loads(l)
            if r["d"] >= from_d: rows[(arm, cell)][r["d"]] = r
if base_dir:  # base rows from another folder, e.g. the gate's: files named oracle-in-<field>-<setup>-<n>p.jsonl
    for f in glob.glob(os.path.join(base_dir, "oracle-in-*.jsonl")):
        cell = os.path.basename(f)[len("oracle-in-"):-6]
        for l in open(f):
            if l.startswith("{"):
                r = json.loads(l)
                if r["d"] >= from_d: rows[("base", cell)][r["d"]] = r
arms = sorted({a for a, _ in rows if a != "base"})
cells = sorted({c for _, c in rows})
for arm in arms:
    pool_up = pool_down = 0; pool_dm = []; pool_bw = pool_aw = pool_n = 0
    print(f"== {arm} v base")
    for c in cells:
        b, a = rows.get(("base", c), {}), rows.get((arm, c), {})
        ds = sorted(set(b) & set(a))
        if not ds: continue
        up = sum(a[x]["win"] > b[x]["win"] for x in ds); down = sum(a[x]["win"] < b[x]["win"] for x in ds)
        dm = [a[x]["margin"] - b[x]["margin"] for x in ds]
        m, h, p = t_p(dm)
        bw = sum(b[x]["win"] for x in ds); aw = sum(a[x]["win"] for x in ds)
        sa = sum(a[x]["secs"] / max(1, a[x]["moves"]) for x in ds) / len(ds); sb = sum(b[x]["secs"] / max(1, b[x]["moves"]) for x in ds) / len(ds)
        print(f"  {c:16s} n={len(ds):4d} win {100*bw/len(ds):5.1f}% -> {100*aw/len(ds):5.1f}%  up/down {up}/{down} sign p {sign_p(up,down):.4f}  dmargin {m:+.2f} ±{h:.2f} p {p:.4f}  s/game {sb:.1f}->{sa:.1f}")
        pool_up += up; pool_down += down; pool_dm += dm; pool_bw += bw; pool_aw += aw; pool_n += len(ds)
    if pool_n:
        m, h, p = t_p(pool_dm)
        print(f"  {'POOLED':16s} n={pool_n:4d} win {100*pool_bw/pool_n:5.1f}% -> {100*pool_aw/pool_n:5.1f}%  up/down {pool_up}/{pool_down} sign p {sign_p(pool_up,pool_down):.4f}  dmargin {m:+.2f} ±{h:.2f} p {p:.4f}")
