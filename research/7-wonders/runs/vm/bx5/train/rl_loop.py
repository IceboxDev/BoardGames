#!/usr/bin/env python3
"""The self-play loop: generation after generation of `sw7 rlgen` + `rl_train.py`, each judged.

usage: rl_loop.py DIR --sw7 b43/build/sw7 --python venv/bin/python --train b43/train/rl_train.py
                  [--gens 40] [--games 20000] [--bc-games 40000] [--bc-epochs 8] [--hidden 512,256]
                  [--league 4] [--pool league:0.4,arch:0.15,tuned:0.35,noisy:0.1] [--eval-games 512]
                  [--keep-data 2] [--hide-hands] [--init-from PREFIX] [--rlgen-extra "k=v ..."]
                  [--eval-cells 6:tuned,7:tuned,6:arch,7:arch]

- --hide-hands (2026-12-14): every net is trained without the other seats' hands (rl_train.py
  --hide-hands, SWP2), so learner and league play only on what a player sees. The 2026-12-13 run
  (run1) did not: its nets read every hand, which inflated its play against the tuned field.
- --init-from PREFIX: gen000 is a copy of PREFIX.policy.bin / PREFIX.value.bin instead of a clone
  of the tuned Architect (the exploiter probe starts from the hidden RL net).
- --rlgen-extra: extra rlgen settings for every generation k >= 1 (e.g. the exploiter's
  "maxlearners=1 strat.iters=300 strat.net=val/net4.bin strat.hybrid=1"; pool kind strat).

- gen000 = behaviour cloning of the tuned Architect (rlgen teacher=tuned): the warm start.
- gen k >= 1: rlgen with the learner = gen k-1 (sampled at tau 1) against a league of the last
  --league generations, Architect, the tuned Architect and noisy Architect; then PPO from gen k-1
  (policy and value). Every generation is resumable: a generation whose nets exist is not redone.
- Threads are read from DIR/threads before every step (default 4), so the loop can be given more
  CPU while it runs (`echo 12 > DIR/threads`).
- Evaluation after every generation, on the fixed deal set RL-EVAL (the same deals every time, so
  generations are paired): the greedy policy (arena me=rlpol) against N-1 tuned Architects and
  N-1 Architects at 6 and 7 seats, --eval-games deals each, plus the tuned Architect itself in the
  same seat once (the bar the policy must clear). One JSON line per generation in
  DIR/progress.jsonl: win rate and mean margin per cell, and paired against the previous
  generation (wins only-one-side counts, margin difference).
- RLD data is regenerable: only the last --keep-data generations' .rld files are kept (their
  .json manifests always are).
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time

p = argparse.ArgumentParser()
p.add_argument("dir")
p.add_argument("--sw7", required=True)
p.add_argument("--python", default=sys.executable)
p.add_argument("--train", required=True)
p.add_argument("--gens", type=int, default=40)
p.add_argument("--games", type=int, default=20000)
p.add_argument("--bc-games", type=int, default=40000)
p.add_argument("--bc-epochs", type=int, default=8)
p.add_argument("--ppo-epochs", type=int, default=2)
p.add_argument("--hidden", default="512,256")
p.add_argument("--lr", type=float, default=3e-4)
p.add_argument("--league", type=int, default=4)
p.add_argument("--pool", default="league:0.4,arch:0.15,tuned:0.35,noisy:0.1")
p.add_argument("--eval-games", type=int, default=512)
p.add_argument("--keep-data", type=int, default=2)
p.add_argument("--hide-hands", action="store_true")
p.add_argument("--init-from")
p.add_argument("--rlgen-extra", default="")
p.add_argument("--eval-cells", default="6:tuned,7:tuned,6:arch,7:arch")
args = p.parse_args()
os.makedirs(args.dir, exist_ok=True)
D = args.dir


def threads():
    try:
        return max(1, int(open(os.path.join(D, "threads")).read().strip()))
    except (OSError, ValueError):
        return 4


def sh(cmd, log):
    print(f"[{time.strftime('%H:%M:%S')}] {' '.join(cmd)}", flush=True)
    with open(log, "a") as f:
        subprocess.run(cmd, check=True, stdout=f, stderr=subprocess.STDOUT)


def gen(k):
    return os.path.join(D, f"gen{k:03d}")


def read_games(path):
    games = {}
    for line in open(path):
        r = json.loads(line)
        if r.get("type") == "game":
            games[r["index"]] = r
    return games


def arena(tag, n, opp, me_args):
    out = os.path.join(D, "eval", f"{tag}-n{n}-{opp}.jsonl")
    if os.path.exists(out) and len(read_games(out)) == args.eval_games:
        return read_games(out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    sh([args.sw7, "arena", f"n={n}", "set=RL-EVAL", f"games={args.eval_games}", f"threads={threads()}",
        f"opp={opp}", "diag=0", *me_args, f"out={out}"], out[:-6] + ".log")
    return read_games(out)


def summarize(g):
    rows = list(g.values())
    w = sum(r["win"] for r in rows)
    m = sum(r["margin"] for r in rows) / len(rows)
    return {"win_rate": round(w / len(rows), 4), "margin": round(m, 3), "deals": len(rows)}


def paired(a, b):
    keys = sorted(set(a) & set(b))
    oa = sum(1 for k in keys if a[k]["win"] and not b[k]["win"])
    ob = sum(1 for k in keys if b[k]["win"] and not a[k]["win"])
    d = [b[k]["margin"] - a[k]["margin"] for k in keys]
    mean = sum(d) / len(d)
    sd = math.sqrt(sum((x - mean) ** 2 for x in d) / max(1, len(d) - 1))
    return {"only_prev": oa, "only_new": ob, "margin_diff": round(mean, 3),
            "margin_z": round(mean / (sd / math.sqrt(len(d))), 2) if sd > 0 else 0.0}


CELLS = [(int(c.split(":")[0]), c.split(":", 1)[1]) for c in args.eval_cells.split(",")]
HIDE = ["--hide-hands"] if args.hide_hands else []
# The bar: the tuned Architect in the measured seat, on the same deals.
bar = {f"n{n}-{o}": summarize(arena("tuned-bar", n, o, ["me=tuned"])) for n, o in CELLS}
print(f"bar (me=tuned): {bar}", flush=True)

done_gens = set()
if os.path.exists(os.path.join(D, "progress.jsonl")):
    done_gens = {json.loads(x)["gen"] for x in open(os.path.join(D, "progress.jsonl")) if x.strip()}
for k in range(args.gens + 1):
    g = gen(k)
    pol, val = g + ".policy.bin", g + ".value.bin"
    log = g + ".log"
    if not (os.path.exists(pol) and os.path.exists(val)):
        data = g + ".rld"
        if k == 0 and args.init_from:
            import shutil
            for ext in (".policy.bin", ".value.bin", ".policy.bin.json", ".value.bin.json"):
                if os.path.exists(args.init_from + ext):
                    shutil.copyfile(args.init_from + ext, g + ext)
        elif k == 0:
            sh([args.sw7, "rlgen", f"games={args.bc_games}", f"out={data}", "teacher=tuned", f"threads={threads()}",
                "seed=1000", f"pool={args.pool}"], log)
            sh([args.python, args.train, g, data, "--mode", "bc", "--epochs", str(args.bc_epochs), "--lr", "1e-3",
                "--hidden", args.hidden, "--threads", str(threads()), *HIDE,
                "--note", "gen000: clone of the tuned Architect"],
               log)
        else:
            prev = gen(k - 1)
            league = ",".join(gen(j) + ".policy.bin" for j in range(max(0, k - args.league), k))
            sh([args.sw7, "rlgen", f"games={args.games}", f"out={data}", f"policy={prev}.policy.bin", "tau=1",
                f"league={league}", f"pool={args.pool}", f"threads={threads()}", f"seed={1000 + k}",
                *args.rlgen_extra.split()], log)
            sh([args.python, args.train, g, data, "--mode", "ppo", "--init-policy", prev + ".policy.bin",
                "--init-value", prev + ".value.bin", "--epochs", str(args.ppo_epochs), "--lr", str(args.lr),
                "--threads", str(threads()), *HIDE, "--note", f"gen{k:03d}: PPO from gen{k - 1:03d}"], log)
        for j in range(0, k - args.keep_data + 1):
            old = gen(j) + ".rld"
            if os.path.exists(old):
                os.remove(old)
    if k in done_gens:
        continue
    # Evaluate (cached per generation).
    res = {}
    for n, o in CELLS:
        cur = arena(f"gen{k:03d}", n, o, ["me=rlpol", f"policy={pol}"])
        cell = {**summarize(cur), "bar": bar[f"n{n}-{o}"]}
        if k > 0:
            cell["vs_prev"] = paired(arena(f"gen{k - 1:03d}", n, o, ["me=rlpol", f"policy={gen(k - 1)}.policy.bin"]),
                                     cur)
        res[f"n{n}-{o}"] = cell
    meta = json.load(open(pol + ".json")) if os.path.exists(pol + ".json") else {"history": [{}], "records": 0}
    line = {"gen": k, "finished": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "eval": res,
            "train_last": meta["history"][-1], "records": meta["records"]}
    with open(os.path.join(D, "progress.jsonl"), "a") as f:
        f.write(json.dumps(line) + "\n")
    print(f"gen {k:03d}: " + "; ".join(
        f"{c} win {v['win_rate']:.3f} (bar {v['bar']['win_rate']:.3f}) margin {v['margin']:+.2f}"
        + (f" vs prev {v['vs_prev']['only_prev']}/{v['vs_prev']['only_new']} m {v['vs_prev']['margin_diff']:+.2f}"
           if "vs_prev" in v else "") for c, v in res.items()), flush=True)
