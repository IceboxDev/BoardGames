#!/usr/bin/env python3
"""Scholar-X (SWP3, Leaders / Cities / Armada) self-play loop: gen000 cloned from Mason, then PPO.

usage: rlx_loop.py DIR --sw7 bNN/build/sw7 --python venv/bin/python --train bNN/train/rl_train.py
                   [--bc 'bc/bc-*.rld' | --bc-games 12000] [--gens 60] [--games 6000] [--bc-epochs 8] [--hidden 512,256]
                   [--league 4] [--anchor 0.25] [--eval-games 400] [--keep-data 2] [--lr 3e-4]

- gen000 = behaviour cloning of Mason: `sw7 rlgenx teacher=mason lshare=1` (the C++ Mason, move for
  move the TS one: tests/xarchitect_parity_test.cpp), or --bc files (ai/learned/x-gen.ts, TS Mason).
- gen k >= 1: `sw7 rlgenx` with the learner = gen k-1 (sampled at tau 1) against a league of gen000
  (the Mason clone, always in) and the last --league generations; Mason itself joins the pool
  (pool mason:--mason-share, rlgenx mason=1) unless DIR/mason holds 0. Then PPO from gen k-1.
- Every generation is resumable (a generation whose nets exist is not redone); threads are read
  from DIR/threads (default 8) before every step.
- Evaluation after every generation, paired (`sw7 xeval`, fixed seed, so generations share deals):
  gen k vs gen000 (the Mason clone) and vs gen k-1, --eval-games deal pairs each, every expansion
  set at 3-7 seats; vs Mason too when DIR/mason is 1. One JSON line per generation in
  DIR/progress.jsonl. The real gate is the TS bench against TS Mason (ai/learned/x-bench.ts).
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys
import time

p = argparse.ArgumentParser()
p.add_argument("dir")
p.add_argument("--sw7", required=True)
p.add_argument("--python", default=sys.executable)
p.add_argument("--train", required=True)
p.add_argument("--bc", help="glob of BC .rld files (default: C++ Mason as teacher)")
p.add_argument("--bc-games", type=int, default=12000)
p.add_argument("--gens", type=int, default=60)
p.add_argument("--games", type=int, default=6000)
p.add_argument("--bc-epochs", type=int, default=8)
p.add_argument("--ppo-epochs", type=int, default=2)
p.add_argument("--hidden", default="512,256")
p.add_argument("--lr", type=float, default=3e-4)
p.add_argument("--vlr", type=float, default=3e-4, help="value baseline learning rate in PPO")
p.add_argument("--league", type=int, default=4)
p.add_argument("--anchor", type=float, default=0.25, help="pool weight of gen000 among the league files")
p.add_argument("--mason-share", type=float, default=0.5, help="pool weight of Mason once DIR/mason is 1")
p.add_argument("--eval-games", type=int, default=400)
p.add_argument("--keep-data", type=int, default=2)
args = p.parse_args()
os.makedirs(args.dir, exist_ok=True)
D = args.dir


def threads():
    try:
        return max(1, int(open(os.path.join(D, "threads")).read().strip()))
    except (OSError, ValueError):
        return 8


def mason():
    try:
        return open(os.path.join(D, "mason")).read().strip() != "0"
    except OSError:
        return True


def sh(cmd, log):
    print(f"[{time.strftime('%H:%M:%S')}] {' '.join(cmd)}", flush=True)
    with open(log, "a") as f:
        subprocess.run(cmd, check=True, stdout=f, stderr=subprocess.STDOUT)


def gen(k):
    return os.path.join(D, f"gen{k:03d}")


LINE = re.compile(r"^(\S+)\s+pairs\s+(\d+)\s+win\s+([\d.]+)% \+-\s+([\d.]+)\s+margin\s+([-+\d.]+) \+-\s+([\d.]+)")


def xeval(tag, a, b):
    out = os.path.join(D, "eval", f"{tag}.txt")
    if not os.path.exists(out):
        os.makedirs(os.path.dirname(out), exist_ok=True)
        tmp = out + ".tmp"
        with open(tmp, "w") as f:
            subprocess.run([args.sw7, "xeval", f"a={a}", f"b={b}", f"games={args.eval_games}", "seed=7",
                            f"threads={threads()}", f"out={out[:-4]}.jsonl"], check=True, stdout=f)
        os.replace(tmp, out)
    rows = {}
    for line in open(out):
        m = LINE.match(line.strip())
        if m:
            rows[m.group(1)] = {"pairs": int(m.group(2)), "win": float(m.group(3)), "win_hw": float(m.group(4)),
                                "margin": float(m.group(5)), "margin_hw": float(m.group(6))}
    return rows


done = set()
prog = os.path.join(D, "progress.jsonl")
if os.path.exists(prog):
    done = {json.loads(x)["gen"] for x in open(prog) if x.strip()}
bc = sorted(glob.glob(args.bc)) if args.bc else []
for k in range(args.gens + 1):
    g = gen(k)
    pol, val = g + ".policy.bin", g + ".value.bin"
    log = g + ".log"
    use_mason = mason()
    if not (os.path.exists(pol) and os.path.exists(val)):
        if k == 0:
            if not bc:
                bc = [g + ".rld"]
                sh([args.sw7, "rlgenx", f"games={args.bc_games}", f"out={bc[0]}", "teacher=mason", "lshare=1",
                    f"threads={threads()}", "seed=1000"], log)
            sh([args.python, args.train, g, *bc, "--mode", "bc", "--epochs", str(args.bc_epochs), "--lr", "1e-3",
                "--hidden", args.hidden, "--threads", str(threads()), "--note", "gen000: clone of Mason" + ("" if args.bc else " (C++ rlgenx teacher=mason)")],
               log)
        else:
            data = g + ".rld"
            prev = gen(k - 1)
            recent = [gen(j) + ".policy.bin" for j in range(max(1, k - args.league), k)]
            # gen000 rides in the league with weight --anchor of the league files (repeated in the list).
            reps = max(1, round(args.anchor * max(1, len(recent)) / max(1e-9, 1 - args.anchor)))
            league = [gen(0) + ".policy.bin"] * reps + recent
            pool = "league:1" + (f",mason:{args.mason_share}" if use_mason else "")
            sh([args.sw7, "rlgenx", f"games={args.games}", f"out={data}", f"policy={prev}.policy.bin", "tau=1",
                f"league={','.join(league)}", f"pool={pool}", f"threads={threads()}", f"seed={5000 + k}",
                *(["mason=1"] if use_mason else [])], log)
            sh([args.python, args.train, g, data, "--mode", "ppo", "--init-policy", prev + ".policy.bin",
                "--init-value", prev + ".value.bin", "--epochs", str(args.ppo_epochs), "--lr", str(args.lr), "--vlr", str(args.vlr),
                "--threads", str(threads()), "--note", f"gen{k:03d}: PPO from gen{k - 1:03d}"
                + (" (mason in pool)" if use_mason else "")], log)
        for j in range(1, k - args.keep_data + 1):
            old = gen(j) + ".rld"
            if os.path.exists(old):
                os.remove(old)
    if k in done:
        continue
    res = {}
    if k > 0:
        res["vs_gen000"] = xeval(f"gen{k:03d}-vs-gen000", pol, gen(0) + ".policy.bin")
        res["vs_prev"] = xeval(f"gen{k:03d}-vs-gen{k - 1:03d}", pol, gen(k - 1) + ".policy.bin")
    if use_mason:
        res["vs_mason"] = xeval(f"gen{k:03d}-vs-mason", pol, "mason")
    meta = json.load(open(pol + ".json")) if os.path.exists(pol + ".json") else {"history": [{}], "records": 0}
    line = {"gen": k, "finished": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "mason_in_pool": use_mason,
            "eval": res, "train_last": meta["history"][-1], "records": meta["records"]}
    with open(prog, "a") as f:
        f.write(json.dumps(line) + "\n")
    print(f"gen {k:03d}: " + "; ".join(f"{c} win {v['all']['win']:.1f}% margin {v['all']['margin']:+.2f}"
                                       for c, v in res.items() if "all" in v), flush=True)
