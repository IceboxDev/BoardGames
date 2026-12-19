#!/usr/bin/env python3
"""Rebuild <dir>/evidence.jsonl rows for gates run before gate.py kept evidence.

usage: gate_backfill.py [--dir gate]

Reads every <dir>/<arm>/gate.json that has no evidence row yet, recomputes the
pooled counts and margin sums from the arena files its cells name, and appends
one row per arm (same shape gate.py writes), oldest gate first. Safe to re-run:
an arm/set pair already in the file is skipped.
"""
import argparse
import glob
import hashlib
import json
import os
import shlex
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import load, sign_test  # noqa: E402

p = argparse.ArgumentParser()
p.add_argument("--dir", default="gate")
args = p.parse_args()
path = os.path.join(args.dir, "evidence.jsonl")


def key(settings):
    return hashlib.sha1(" ".join(sorted(shlex.split(settings))).encode()).hexdigest()[:10]


have = set()
if os.path.exists(path):
    with open(path) as f:
        for line in f:
            if line.strip():
                r = json.loads(line)
                have.add((r["arm"], r["set"]))

gates = []
for g in glob.glob(os.path.join(args.dir, "*", "gate.json")):
    with open(g) as f:
        gates.append(json.load(f))
gates.sort(key=lambda d: d["finished"])
added = 0
with open(path, "a") as out:
    for d in gates:
        if (d["name"], d["set"]) in have:
            continue
        ob = oa = deals = 0
        mn, ms, mss = 0, 0.0, 0.0
        for c in d["cells"]:
            _, gb = load(c["base_file"])
            _, ga = load(c["arm_file"])
            keys = sorted(set(gb) & set(ga))
            ob += sum(1 for k in keys if gb[k]["win"] and not ga[k]["win"])
            oa += sum(1 for k in keys if ga[k]["win"] and not gb[k]["win"])
            deals += len(keys)
            diffs = [ga[k]["margin"] - gb[k]["margin"] for k in keys]
            mn += len(diffs)
            ms += sum(diffs)
            mss += sum(x * x for x in diffs)
        row = {"finished": d["finished"], "gate": d["name"], "arm": d["name"], "arm_key": key(d["arm"]),
               "base_key": key(d["base"]), "settings": d["arm"], "base": d["base"], "set": d["set"],
               "sizes": d["sizes"], "opps": d["opps"], "games": d["games"], "verdict": d["verdict"] + " (old rule)",
               "deals": deals, "only_base": ob, "only_arm": oa, "sign_p": round(sign_test(ob, oa), 5),
               "margin_n": mn, "margin_sum": ms, "margin_sumsq": mss, "backfilled": True}
        out.write(json.dumps(row) + "\n")
        added += 1
        print(f"{d['finished']} {d['name']:12s} set {d['set']:7s} only base {ob:4d} only arm {oa:4d} "
              f"p {row['sign_p']}  arm_key {row['arm_key']}")
print(f"{added} gate(s) added to {path}")
