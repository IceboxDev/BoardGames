"""Missed wins: a lower bound on Strategist's regret on a deal set.

usage: python regret.py <base.jsonl> <ref.jsonl> [<ref.jsonl> ...] [--json out.json]

`base` is an arena file of the player under test; each `ref` is an arena file on
the same deals (same set, n, opponents — checked) with another player in the
measured seat (me=arch / me=sciarch / self=<plan> / sseed=k ...). A deal the base
lost and some reference won is a missed win: a policy that exists won it, so
the base's loss there is not the deal's fault. Reports per reference and the
union, and lists the deals.

Compare unions of EQUAL size only: k re-rolls of the base itself (sseed=1..k)
rescue some deals by search luck alone, so a union of k plan arms means
something only against the union of k re-rolls.
"""
import argparse
import json

p = argparse.ArgumentParser()
p.add_argument("base")
p.add_argument("refs", nargs="+")
p.add_argument("--json")
args = p.parse_args()


def load(path):
    cfg, games = None, {}
    for line in open(path):
        r = json.loads(line)
        if r["type"] == "config":
            cfg = r
        elif r["type"] == "game":
            games[r["index"]] = r
    return cfg, games


def deal_key(cfg):
    return (cfg["set"], cfg["n"], cfg["opp"])


bcfg, base = load(args.base)
lost = sorted(i for i, g in base.items() if not g["win"])
out = {"base": args.base, "deals": len(base), "lost": len(lost), "refs": []}
union = set()
print(f"{args.base}: {len(base)} deals, {len(lost)} lost")
for path in args.refs:
    cfg, games = load(path)
    if deal_key(cfg) != deal_key(bcfg):
        raise SystemExit(f"{path}: deals {deal_key(cfg)} differ from the base's {deal_key(bcfg)}")
    covered = [i for i in lost if i in games]
    for i in covered:  # same deal really: the seat and Edifice come from the deal
        if games[i]["seat"] != base[i]["seat"] or games[i]["edifice"] != base[i]["edifice"]:
            raise SystemExit(f"{path}: deal {i} differs from the base's")
    won = sorted(i for i in covered if games[i]["win"])
    union |= set(won)
    me = cfg.get("me", "strat")
    label = me + "".join(f" {k}={cfg[k]}" for k in ("self", "plans", "sseed") if cfg.get(k))
    print(f"  {label:28s} covers {len(covered):4d} lost deals, wins {len(won):3d}  ({path})")
    out["refs"].append({"path": path, "label": label, "covered": len(covered), "won": won})
print(f"  union of {len(args.refs)}: {len(union)} of {len(lost)} lost deals won by some reference: {sorted(union)}")
out["union"] = sorted(union)
if args.json:
    json.dump(out, open(args.json, "w"), indent=1)
