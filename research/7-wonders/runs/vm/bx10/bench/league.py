#!/usr/bin/env python3
"""League: every agent on the same deals against several opponent pools, rated together.

The /train-review of 2026-12-13 (Fix 1): a gate against N-1 Architects measures how well an
agent exploits one deterministic bot it predicts exactly; it is blind to general strength
(Strategist 75-78% vs Architect at 6p, 58% vs tuned, 49% vs tuned at 7p; a person beats both).
The league measures each agent against many kinds of table and fits one rating.

usage: league.py NAME --agent live "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin" \
                      --agent deep "iters=27000 ..." --agent tuned "me=tuned" ...
                 [--pools arch,tuned,tunedx,mix,arch+tuned] [--copies live] [--sizes 6,7] [--games 256]
                 [--ref live] [--set L-NAME] [--threads 12] [--sw7 ./build/sw7] [--dir league] [--note ...]

- An agent is the measured seat's arena settings (a Strategist config, or `me=<bot>` for a bot).
- A pool is the other seats: arena opp= kinds ("a+b" = drawn from both; "mix" = Architect, noisy
  Architect and the five style bots). `--copies REF` adds the pool "copies": every other seat is a
  Strategist playing agent REF's settings (arena opp=strat opp.<key>=...) — N-1 copies of the
  previous best, the ladder a new version must climb (the owner beat 6 Strategists).
- Every agent plays every (size, pool) cell on the SAME deals (set L-NAME unless --set), so any two
  agents are paired deal for deal.
- Per agent and cell: win rate (Wilson CI), mean margin (CI), mean finishing rank. Against --ref
  (default: the first agent): paired margin z and exact sign test on wins, per cell and pooled
  over cells (pooled = equal weight per deal; read cells too: pools pull different ways).
- Rating: one Plackett-Luce fit (Hunter's MM) over every seat of every game — agents, bot kinds
  and copies (a copy is its agent's player) — on a 400*log10 scale with Architect at 0, with
  95% intervals from a bootstrap over games. Every finishing order counts, not only the winner.
- Cells are cached: <dir>/<agent>/<hash of settings + file contents>-<set>-n<n>-<pool>.jsonl;
  a file is reused only when its config line carries the same set, size, pool and settings and it
  holds every deal. Results go to <dir>/<NAME>.league.json and one line per agent to
  <dir>/league.jsonl (append-only: the league's history), plus a newest-first entry in
  <dir>/CHANGELOG.md.

Guards (/train-review 2026-12-14, Fix 5 — every one of them would have voided L1/L2):
- `--learned NET` adds the pool "learned": every other seat plays the self-play policy NET (arena
  opp=rlpol opp.policy=NET) — a field that is NOT the Architect family. An SWP1 net (trained on
  every hand) gets rlhide=1, so it reads only its own hand; the arena refuses a peeking net.
- Compute matching: an agent that differs from --ref in a compute key (iters, worlds, roots, piters)
  AND in anything else confounds the two — refused unless named in --allow-confound.
- An agent that changes how the search models the other seats (oppw, oppmodel, rollpol, rollwho,
  policy) measured only against Architect-family pools — where modelling them as Architect is
  already exact — gets a warning, and the report records `architect_only_pools`.
- `--copies REF` refuses a REF whose settings the copies cannot carry (a key the arena's opp.<key>
  does not take would be silently dropped from the copies).
- Fewer than 512 deals per cell is reported as underpowered (L1's one +0.8 margin was ~2 SE).
"""
import argparse
import hashlib
import json
import math
import os
import random
import shlex
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from compare import load, sign_test, wilson  # noqa: E402

FILE_KEYS = ("net", "policy", "opp.net", "opp.policy")
MIX = "arch,noisy,sci,mil,civ,com,bal"

p = argparse.ArgumentParser()
p.add_argument("name")
p.add_argument("--agent", nargs=2, action="append", metavar=("NAME", "SETTINGS"), default=[], required=True)
p.add_argument("--pools", default="arch,tuned,tunedx,mix")
p.add_argument("--copies", help="agent whose settings the 'copies' pool plays at every other seat")
p.add_argument("--sizes", default="6,7")
p.add_argument("--games", type=int, default=512)
p.add_argument("--learned", help="policy net the 'learned' pool plays at every other seat (arena opp=rlpol)")
p.add_argument("--allow-confound", action="append", default=[], metavar="AGENT",
               help="accept AGENT differing from --ref in compute AND other settings")
p.add_argument("--ref", help="agent the others are compared with (default: the first)")
p.add_argument("--set")
p.add_argument("--threads", type=int, default=12)
p.add_argument("--sw7", default="./build/sw7")
p.add_argument("--dir", default="league")
p.add_argument("--boot", type=int, default=200, help="bootstrap resamples for the rating intervals")
p.add_argument("--note", default="")
p.add_argument("--report-only", action="store_true", help="never run sw7: report what the cache holds")
args = p.parse_args()

agents = dict(args.agent)
if len(agents) != len(args.agent):
    p.error("agent names must differ")
ref = args.ref or args.agent[0][0]
if ref not in agents:
    p.error(f"--ref {ref} is not an agent")
pools = [x for x in args.pools.split(",") if x]
if args.copies:
    if args.copies not in agents:
        p.error(f"--copies {args.copies} is not an agent")
    if any(t.startswith("me=") for t in shlex.split(agents[args.copies])):
        p.error("--copies needs a Strategist agent (a bot pool is a plain pool: use its name)")
    pools.append("copies")
if args.learned:
    if not os.path.exists(args.learned):
        p.error(f"--learned {args.learned}: no such file")
    pools.append("learned")
sizes = [int(x) for x in args.sizes.split(",")]


def settings_dict(settings):
    return dict(tok.partition("=")[::2] for tok in shlex.split(settings))


COMPUTE_KEYS = {"iters", "worlds", "roots", "piters"}
OPP_MODEL_KEYS = {"oppw", "oppmodel", "rollpol", "rollwho", "policy"}
COPY_KEYS = {"iters", "worlds", "hybrid", "endgame", "mw", "oppmodel", "puct", "netcands", "oppw", "self", "net",
             "policy"}
NON_ARCH_POOLS = {"copies", "learned", "strat", "rlpol", "policy"}
warnings = []
ref_s = settings_dict(agents[ref])
for name, st in agents.items():
    if name == ref:
        continue
    a = settings_dict(st)
    diff = {k for k in set(a) | set(ref_s) if a.get(k) != ref_s.get(k)}
    if diff & COMPUTE_KEYS and diff - COMPUTE_KEYS and name not in args.allow_confound:
        p.error(f"agent {name} differs from {ref} in compute ({', '.join(sorted(diff & COMPUTE_KEYS))}) AND in "
                f"{', '.join(sorted(diff - COMPUTE_KEYS))}: a difference could come from either. Match the "
                f"compute, or pass --allow-confound {name}")
    if diff & OPP_MODEL_KEYS and not any(pl in NON_ARCH_POOLS for pl in pools):
        warnings.append(f"{name} changes the opponent model ({', '.join(sorted(diff & OPP_MODEL_KEYS))}) but every "
                        f"pool is Architect-family, where modelling them as Architect is already exact: add "
                        f"--learned and/or --copies")
architect_only = not any(pl in NON_ARCH_POOLS for pl in pools)
if args.copies:
    extra = {k for k in settings_dict(agents[args.copies]) if k not in COPY_KEYS and k not in {"cands", "tcands",
                                                                                              "fast"}}
    if extra:
        p.error(f"--copies {args.copies}: the copies cannot carry {', '.join(sorted(extra))} (arena opp.<key>)")
if args.games < 512:
    warnings.append(f"--games {args.games} < 512: underpowered (a 0.8-point margin is ~2 SE at 256)")
for w in warnings:
    print(f"WARNING: {w}", flush=True)
deal_set = args.set or f"L-{args.name}"
if deal_set.upper().startswith("GOAL"):
    p.error("GOAL* sets are reserved for goal reports (gate.py --goal-report)")
os.makedirs(args.dir, exist_ok=True)
try:
    with open("/proc/self/oom_score_adj", "w") as f:
        f.write("1000")
    os.nice(15)
except OSError:
    pass


def content_hash(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()[:12]


def canon(settings):
    out = []
    for tok in shlex.split(settings):
        k, _, v = tok.partition("=")
        out.append(f"{k}=@{content_hash(v)}" if k in FILE_KEYS and os.path.exists(v) else tok)
    return " ".join(sorted(out))


def pool_args(pool):
    """Arena arguments for the other seats of a pool."""
    if pool == "copies":
        opp = ["opp=strat"]
        for tok in shlex.split(agents[args.copies]):
            k, _, v = tok.partition("=")
            if k in ("iters", "worlds", "hybrid", "endgame", "mw", "oppmodel", "puct", "netcands", "oppw", "self",
                     "net", "policy"):
                opp.append(f"opp.{k}={v}")
        return opp
    if pool == "learned":
        with open(args.learned, "rb") as f:
            magic = f.read(4)
        return ["opp=rlpol", f"opp.policy={args.learned}"] + (["rlhide=1"] if magic == b"SWP1" else [])
    return [f"opp={MIX if pool == 'mix' else pool.replace('+', ',')}"]


def cell_path(agent, n, pool):
    key = hashlib.sha1((canon(agents[agent]) + " | " + canon(" ".join(pool_args(pool)))).encode()).hexdigest()[:10]
    return os.path.join(args.dir, agent, f"{key}-{deal_set}-n{n}-{pool}.jsonl")


def valid(path, n):
    if not os.path.exists(path):
        return False
    try:
        cfg, games = load(path)
    except (SystemExit, ValueError, KeyError, json.JSONDecodeError):
        return False
    return cfg.get("set") == deal_set and cfg.get("n") == n and len(games) == args.games


def run_cell(agent, n, pool):
    out = cell_path(agent, n, pool)
    if valid(out, n):
        return load(out)[1]
    if args.report_only:
        return None
    os.makedirs(os.path.dirname(out), exist_ok=True)
    if os.path.exists(out):
        os.replace(out, out + ".stale")
    cmd = [args.sw7, "arena", f"n={n}", f"set={deal_set}", f"games={args.games}", f"threads={args.threads}",
           *pool_args(pool), *shlex.split(agents[agent]), f"out={out}"]
    print(f"  {' '.join(cmd)}", flush=True)
    t0 = time.time()
    with open(out[: -len(".jsonl")] + ".log", "w") as log:
        subprocess.run(cmd, check=True, stdout=log, stderr=subprocess.STDOUT)
    print(f"  done in {time.time() - t0:.0f} s", flush=True)
    if not valid(out, n):
        raise SystemExit(f"{out}: the arena run did not produce {args.games} deals")
    return load(out)[1]


def rank_of(g):
    sc = g["scores"]
    return 1 + sum(1 for i, v in enumerate(sc) if i != g["seat"] and v > sc[g["seat"]])


def mean_ci(xs):
    n = len(xs)
    if n < 2:
        return (sum(xs) / max(1, n), float("nan"), float("nan"))
    m = sum(xs) / n
    sd = math.sqrt(sum((x - m) ** 2 for x in xs) / (n - 1))
    return (m, m - 1.96 * sd / math.sqrt(n), m + 1.96 * sd / math.sqrt(n))


def paired(ga, gb):
    """b against a on shared deals: wins sign test, margin z, rank difference."""
    keys = sorted(set(ga) & set(gb))
    oa = sum(1 for k in keys if ga[k]["win"] and not gb[k]["win"])
    ob = sum(1 for k in keys if gb[k]["win"] and not ga[k]["win"])
    d = [gb[k]["margin"] - ga[k]["margin"] for k in keys]
    m, lo, hi = mean_ci(d)
    se = (hi - m) / 1.96 if len(d) > 1 and hi == hi else float("inf")
    z = m / se if se and se != float("inf") and se > 0 else 0.0
    dr = [rank_of(ga[k]) - rank_of(gb[k]) for k in keys]  # > 0: b finishes higher
    return {"deals": len(keys), "only_ref": oa, "only_agent": ob, "sign_p": round(sign_test(oa, ob), 5),
            "margin_diff": round(m, 3), "margin_ci": [round(lo, 3), round(hi, 3)], "margin_z": round(z, 3),
            "margin_p": round(math.erfc(abs(z) / math.sqrt(2)), 5), "rank_gain": round(sum(dr) / max(1, len(dr)), 3),
            "_d": d, "_oa": oa, "_ob": ob, "_dr": dr}


# ---------------------------------------------------------------- play
t_start = time.time()
games = {}  # (agent, n, pool) -> {deal key: row}
for n in sizes:
    for pool in pools:
        for agent in agents:
            print(f"{agent} n={n} pool={pool}", flush=True)
            g = run_cell(agent, n, pool)
            if g is not None:
                games[(agent, n, pool)] = g

# ---------------------------------------------------------------- per agent
summary = {}
for agent in agents:
    cells = {}
    for n in sizes:
        for pool in pools:
            g = games.get((agent, n, pool))
            if not g:
                continue
            rows = list(g.values())
            w = sum(r["win"] for r in rows)
            lo, hi = wilson(w, len(rows))
            m, mlo, mhi = mean_ci([r["margin"] for r in rows])
            cells[f"n{n}-{pool}"] = {"deals": len(rows), "wins": w, "win_rate": round(w / len(rows), 4),
                                     "win_ci": [round(lo, 4), round(hi, 4)], "margin": round(m, 3),
                                     "margin_ci": [round(mlo, 3), round(mhi, 3)],
                                     "mean_rank": round(sum(rank_of(r) for r in rows) / len(rows), 3),
                                     "sec_per_game": round(sum(r["ms_total"] for r in rows) / 1000 / len(rows), 2)}
    vs = {}
    if agent != ref:
        all_d, all_oa, all_ob, all_dr = [], 0, 0, []
        for n in sizes:
            for pool in pools:
                ga, gb = games.get((ref, n, pool)), games.get((agent, n, pool))
                if not ga or not gb:
                    continue
                c = paired(ga, gb)
                all_d += c.pop("_d")
                all_oa += c.pop("_oa")
                all_ob += c.pop("_ob")
                all_dr += c.pop("_dr")
                vs[f"n{n}-{pool}"] = c
        if all_d:
            m, lo, hi = mean_ci(all_d)
            se = (hi - m) / 1.96 if hi == hi else float("inf")
            z = m / se if se > 0 and se != float("inf") else 0.0
            vs["pooled"] = {"deals": len(all_d), "only_ref": all_oa, "only_agent": all_ob,
                            "sign_p": round(sign_test(all_oa, all_ob), 5), "margin_diff": round(m, 3),
                            "margin_ci": [round(lo, 3), round(hi, 3)], "margin_z": round(z, 3),
                            "margin_p": round(math.erfc(abs(z) / math.sqrt(2)), 5),
                            "rank_gain": round(sum(all_dr) / len(all_dr), 3)}
    summary[agent] = {"settings": agents[agent], "canon": canon(agents[agent]), "cells": cells, "vs_ref": vs}

# ---------------------------------------------------------------- Plackett-Luce rating
# Each game: the seats in finishing order (by score; ties keep seat order), each seat a player:
# the measured seat = its agent, a copy = the copied agent, a bot seat = its kind.
orders = []
for (agent, n, pool), g in games.items():
    for r in g.values():
        who = []
        for i, kind in enumerate(r["opponents"]):
            if kind == "me":
                who.append(agent)
            elif kind == "strat":
                who.append(args.copies or "strat")
            elif kind == "rlpol" and pool == "learned":
                who.append("learned")
            else:
                who.append(f"bot:{kind}")
        seats = sorted(range(len(who)), key=lambda i: -r["scores"][i])
        orders.append([who[i] for i in seats])


def fit_pl(orders, iters=300):
    players = sorted({x for o in orders for x in o})
    idx = {x: i for i, x in enumerate(players)}
    obs = [[idx[x] for x in o] for o in orders]
    wins = [0.0] * len(players)
    for o in obs:
        for j in range(len(o) - 1):  # every stage's chosen player (the last place is no "win")
            wins[o[j]] += 1
    g = [1.0] * len(players)
    for _ in range(iters):
        den = [0.0] * len(players)
        for o in obs:
            tail = [0.0] * len(o)
            acc = 0.0
            for j in range(len(o) - 1, -1, -1):
                acc += g[o[j]]
                tail[j] = acc
            run = 0.0
            for j in range(len(o)):
                if j < len(o) - 1:
                    run += 1.0 / tail[j]
                den[o[j]] += run
        new = [wins[i] / den[i] if den[i] > 0 and wins[i] > 0 else 1e-6 for i in range(len(players))]
        s = sum(new)
        new = [x * len(players) / s for x in new]
        done = max(abs(math.log(a) - math.log(b)) for a, b in zip(new, g)) < 1e-7
        g = new
        if done:
            break
    anchor = g[idx["bot:arch"]] if "bot:arch" in idx else g[0]
    return {x: 400 * math.log10(g[idx[x]] / anchor) for x in players}


rating = fit_pl(orders) if orders else {}
boot = {x: [] for x in rating}
rng = random.Random(12345)
for _ in range(args.boot if orders else 0):
    sample = [orders[rng.randrange(len(orders))] for _ in orders]
    for x, v in fit_pl(sample, iters=150).items():
        boot.setdefault(x, []).append(v)
ratings = {}
for x, v in sorted(rating.items(), key=lambda kv: -kv[1]):
    b = sorted(boot.get(x, []))
    ci = [round(b[int(0.025 * len(b))], 1), round(b[int(0.975 * len(b)) - 1], 1)] if len(b) >= 20 else None
    ratings[x] = {"rating": round(v, 1), "ci95": ci}

# ---------------------------------------------------------------- report
finished = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
print(f"\n== league {args.name}: set {deal_set}, sizes {args.sizes}, pools {','.join(pools)}, "
      f"{args.games} deals per cell; ref {ref}")
print("ratings (Plackett-Luce over every seat; Architect = 0):")
for x, r in ratings.items():
    ci = f" [{r['ci95'][0]:+.0f}, {r['ci95'][1]:+.0f}]" if r["ci95"] else ""
    print(f"  {x:<24} {r['rating']:+7.1f}{ci}")
for agent, s in summary.items():
    print(f"{agent}: {s['settings']}")
    for cell, c in s["cells"].items():
        line = (f"    {cell:<16} win {c['win_rate']:.1%} [{c['win_ci'][0]:.1%}-{c['win_ci'][1]:.1%}]  "
                f"margin {c['margin']:+.2f}  rank {c['mean_rank']:.2f}  {c['sec_per_game']} s/game")
        v = s["vs_ref"].get(cell)
        if v:
            line += (f"  | vs {ref}: margin {v['margin_diff']:+.2f} (z {v['margin_z']:+.2f}), wins "
                     f"{v['only_ref']}/{v['only_agent']} p {v['sign_p']}, rank {v['rank_gain']:+.3f}")
        print(line)
    v = s["vs_ref"].get("pooled")
    if v:
        print(f"    pooled vs {ref}: margin {v['margin_diff']:+.2f} [{v['margin_ci'][0]:+.2f}, {v['margin_ci'][1]:+.2f}] "
              f"(z {v['margin_z']:+.2f}, p {v['margin_p']}); wins only {ref} {v['only_ref']} / only {agent} "
              f"{v['only_agent']} (p {v['sign_p']}); rank gain {v['rank_gain']:+.3f}")
out = {"league": args.name, "set": deal_set, "sizes": sizes, "pools": pools, "copies": args.copies,
       "games": args.games, "ref": ref, "agents": summary, "ratings": ratings, "finished": finished,
       "hours": round((time.time() - t_start) / 3600, 2), "sw7": args.sw7, "note": args.note,
       "complete": all((a, n, pl) in games for a in agents for n in sizes for pl in pools),
       "learned": args.learned, "learned_sha": content_hash(args.learned) if args.learned else None,
       "architect_only_pools": architect_only, "warnings": warnings, "allow_confound": args.allow_confound}
with open(os.path.join(args.dir, f"{args.name}.league.json"), "w") as f:
    json.dump(out, f, indent=1)
if out["complete"] and not args.report_only:
    with open(os.path.join(args.dir, "league.jsonl"), "a") as f:
        for agent, s in summary.items():
            f.write(json.dumps({"finished": finished, "league": args.name, "set": deal_set, "sizes": sizes,
                                "pools": pools, "agent": agent, "canon": s["canon"],
                                "rating": ratings.get(agent), "vs_ref": s["vs_ref"].get("pooled"), "ref": ref,
                                "architect_only_pools": architect_only, "warnings": warnings})
                    + "\n")
    # Newest-first human index of leagues.
    cl = os.path.join(args.dir, "CHANGELOG.md")
    old = open(cl).read() if os.path.exists(cl) else "# League changelog (newest first)\n\n"
    head, _, rest = old.partition("\n\n")
    lines = [f"## {finished} {args.name}", f"set {deal_set}, sizes {args.sizes}, pools {','.join(pools)}, "
             f"{args.games} deals/cell, ref {ref}" + (" — ARCHITECT-ONLY POOLS" if architect_only else "")]
    if args.note:
        lines.append(f"**Note:** {args.note}")
    for agent, s in summary.items():
        r = ratings.get(agent) or {}
        v = s["vs_ref"].get("pooled")
        lines.append(f"- {agent}: rating {r.get('rating')} {r.get('ci95')}" +
                     (f"; vs {ref} margin {v['margin_diff']:+.2f} {v['margin_ci']} p {v['margin_p']}, wins "
                      f"{v['only_ref']}/{v['only_agent']} p {v['sign_p']}" if v else " (ref)"))
    lines += [f"- WARNING: {w}" for w in warnings]
    with open(cl, "w") as f:
        f.write(head + "\n\n" + "\n".join(lines) + "\n\n" + rest)
