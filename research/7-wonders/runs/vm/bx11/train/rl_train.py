#!/usr/bin/env python3
"""Train the self-play policy (and its value baseline) from `sw7 rlgen` data (RLD1).

The /train-review of 2026-12-13, Fix 4: a policy learned by league self-play, so the AI
can learn play its Architect-bound search never sees.

usage: rl_train.py OUT_PREFIX DATA.rld [DATA2.rld ...]
         [--mode bc|ppo] [--init-policy P.policy.bin] [--init-value V.value.bin]
         [--hidden 512,256] [--epochs 2] [--lr 3e-4] [--batch 4096] [--tau 1.0]
         [--clip 0.2] [--entropy 0.01] [--holdout 0.05] [--threads 8] [--seed 1] [--note ...]
         [--hide-hands] [--allow-mixed-views]

--hide-hands: the other seats' hand blocks (seat blocks 1..6, features 52..131 of each) are zeroed in
every record before training, for the policy and its value baseline, and the policy is written as
SWP2 — a net that never sees a hand a player can't see (value.hpp PolicyNet). Records always carry
the full features, so the same data trains either kind. The data's own manifests say what its
players saw (rlgen policy_view): PPO on records played by a peeking policy with --hide-hands (or by a
hidden one without it) mixes two input spaces in one ratio, and is refused unless --allow-mixed-views.

Writes OUT_PREFIX.policy.bin (SWP1, or SWP2 with --hide-hands: valueFeatures -> 240 logits, rl.hpp actions) and
OUT_PREFIX.value.bin (SWV1: sigmoid = the seat's expected reward), each with a .json:
data manifests (every <data>.json), settings, per-epoch metrics, and whether the net
changed from its starting weights.

- bc:  cross entropy of the recorded action under a softmax over that decision's actions
       (behaviour cloning of a teacher, e.g. `rlgen teacher=tuned`): the warm start.
- ppo: clipped surrogate (Schulman et al. 2017) on the recorded actions, which were sampled
       at temperature --tau by the policy that generated the data (its log-probability is in
       each record). Advantage = reward - V(s), V the value net before this update, normalised
       over the data; + entropy bonus. Reward = 0.5 * win + 0.5 * (n - rank) / (n - 1).
- The value net always trains (binary cross entropy against the reward) and reports its
  holdout loss and explained variance.
- Holdout: --holdout of the GAMES (whole games, by id per file) for every metric.
- Metrics per epoch: policy loss, entropy, approx KL (old -> new), clip fraction, holdout
  top-1 against the recorded action, value loss and explained variance.
"""
import argparse
import hashlib
import json
import math
import os
import struct
import sys
import time

import numpy as np
import torch

POLICY_OUT = 240  # SWP1/SWP2 (943 features); SWP3 data (1528 features) sets XPOLICY_OUT below
VAL_FEATS, XFEATS, XPOLICY_OUT = 943, 1528, 1488  # value.hpp / xpolicy.hpp

p = argparse.ArgumentParser()
p.add_argument("out")
p.add_argument("data", nargs="+")
p.add_argument("--mode", choices=("bc", "ppo"), default="ppo")
p.add_argument("--init-policy")
p.add_argument("--init-value")
p.add_argument("--hidden", default="512,256")
p.add_argument("--epochs", type=int, default=2)
p.add_argument("--lr", type=float, default=3e-4)
p.add_argument("--vlr", type=float, default=1e-3)
p.add_argument("--batch", type=int, default=4096)
p.add_argument("--tau", type=float, default=1.0)
p.add_argument("--clip", type=float, default=0.2)
p.add_argument("--entropy", type=float, default=0.01)
p.add_argument("--holdout", type=float, default=0.05)
p.add_argument("--threads", type=int, default=8)
p.add_argument("--seed", type=int, default=1)
p.add_argument("--note", default="")
p.add_argument("--hide-hands", action="store_true", help="zero the other seats' hands; write SWP2")
p.add_argument("--allow-mixed-views", action="store_true",
               help="PPO on data whose players saw hands differently from this net")
args = p.parse_args()
torch.set_num_threads(args.threads)
torch.manual_seed(args.seed)
rng = np.random.default_rng(args.seed)


# ---------------------------------------------------------------- data
def read_rld(path, file_no):
    with open(path, "rb") as f:
        raw = f.read()
    if raw[:4] != b"RLD1":
        raise SystemExit(f"{path}: not an RLD1 file")
    feats = struct.unpack_from("<i", raw, 4)[0]
    off = 8
    game, n, reward, win, logp, chosen = [], [], [], [], [], []
    acts, ptr, idx, val = [], [0], [], []
    head = struct.Struct("<iBBBBfffBB")
    end = len(raw)
    while off + head.size <= end:
        g, nn, _seat, _age, _turn, r, w, lp, na, ch = head.unpack_from(raw, off)
        off += head.size
        a = np.frombuffer(raw, dtype="<u2", count=na, offset=off)
        off += 2 * na
        nnz = struct.unpack_from("<H", raw, off)[0]
        off += 2
        fi = np.frombuffer(raw, dtype="<u2", count=nnz, offset=off)
        off += 2 * nnz
        fv = np.frombuffer(raw, dtype="<f4", count=nnz, offset=off)
        off += 4 * nnz
        if off > end:
            break  # a partial last record (the file was still being written)
        game.append(g * 64 + file_no)  # unique across files
        n.append(nn)
        reward.append(r)
        win.append(w)
        logp.append(lp)
        chosen.append(ch)
        acts.append(a)
        idx.append(fi)
        val.append(fv)
        ptr.append(ptr[-1] + nnz)
    return feats, dict(game=np.array(game, np.int64), n=np.array(n, np.int8), reward=np.array(reward, np.float32),
                       win=np.array(win, np.float32), logp=np.array(logp, np.float32),
                       chosen=np.array(chosen, np.int64), acts=acts, idx=idx, val=val)


t0 = time.time()
parts, manifests, feats = [], [], None
for k, path in enumerate(args.data):
    f, d = read_rld(path, k)
    feats = feats or f
    if f != feats:
        raise SystemExit(f"{path}: {f} features, others have {feats}")
    parts.append(d)
    mpath = path + ".json"
    manifests.append({"path": path, "records": len(d["game"]),
                      "manifest": json.load(open(mpath)) if os.path.exists(mpath) else None})
# What the data's players saw (rlgen manifest policy_view: "learner:hidden,league:hide", "...PEEKS"):
views = [((m["manifest"] or {}).get("policy_view") or "") for m in manifests]
if args.mode == "ppo" and feats != XFEATS:  # SWP3 features are always the seat's own view
    peeking = [m["path"] for m, v in zip(manifests, views) if "learner:PEEKS" in v or (v == "" and m["manifest"])]
    hiding = [m["path"] for m, v in zip(manifests, views) if "learner:hidden" in v or "learner:hide" in v]
    bad = peeking if args.hide_hands else hiding
    if bad and not args.allow_mixed_views:
        raise SystemExit(f"{bad[0]}: its learner {'read every hand' if args.hide_hands else 'saw only its own hand'}, "
                         f"this net {'hides' if args.hide_hands else 'reads'} them: the PPO ratio would mix input "
                         f"spaces (pass --allow-mixed-views to accept; old data has no policy_view = PEEKS)")
N = sum(len(d["game"]) for d in parts)
game = np.concatenate([d["game"] for d in parts])
reward = np.concatenate([d["reward"] for d in parts])
win = np.concatenate([d["win"] for d in parts])
logp_old = np.concatenate([d["logp"] for d in parts])
chosen = np.concatenate([d["chosen"] for d in parts])
seats = np.concatenate([d["n"] for d in parts])
acts_list = [a for d in parts for a in d["acts"]]
maxa = max(len(a) for a in acts_list)
acts = np.zeros((N, maxa), np.int64)
mask = np.zeros((N, maxa), bool)
for i, a in enumerate(acts_list):
    acts[i, : len(a)] = a
    mask[i, : len(a)] = True
rows = np.concatenate([np.full(len(v), i, np.int64) for i, v in enumerate(v for d in parts for v in d["val"])])
cols = np.concatenate([i for d in parts for i in d["idx"]]).astype(np.int64)
vals = np.concatenate([v for d in parts for v in d["val"]]).astype(np.float32)
SEAT_FEATS, HAND_OFFSET, HAND_WIDTH, MAX_SEATS = 132, 52, 80, 7
HIDDEN_COLS = np.array([k * SEAT_FEATS + HAND_OFFSET + j for k in range(1, MAX_SEATS) for j in range(HAND_WIDTH)])
if args.hide_hands:
    gone = np.isin(cols, HIDDEN_COLS)
    vals[gone] = 0.0
    print(f"--hide-hands: zeroed {int(gone.sum())} of {len(vals)} stored values (other seats' hands)", flush=True)
ptr = np.zeros(N + 1, np.int64)
np.add.at(ptr, rows + 1, 1)
ptr = np.cumsum(ptr)
# Leaders / Cities / Armada data (sw7 rlgenx, ai/learned/x-gen.ts): SWP3 nets, whose features already hold
# only what the seat sees (xpolicy.hpp), so --hide-hands has nothing to hide there.
XMODE = feats == XFEATS
if XMODE:
    POLICY_OUT = XPOLICY_OUT
    if args.hide_hands:
        raise SystemExit("--hide-hands is for SWP1/SWP2 data; SWP3 features never hold another seat's hand")
elif feats != VAL_FEATS:
    raise SystemExit(f"data has {feats} features: neither valueFeatures ({VAL_FEATS}) nor xFeatures ({XFEATS})")
print(f"{N} records from {len(args.data)} file(s), {feats} features, max {maxa} actions, "
      f"read in {time.time() - t0:.0f} s", flush=True)

games = np.unique(game)
held = set(rng.choice(games, size=max(1, int(len(games) * args.holdout)), replace=False).tolist())
is_hold = np.array([g in held for g in game])
train_ix, hold_ix = np.where(~is_hold)[0], np.where(is_hold)[0]
print(f"holdout: {len(held)} of {len(games)} games ({len(hold_ix)} records)", flush=True)

colsT, valsT = torch.from_numpy(cols), torch.from_numpy(vals)


def dense(ix):
    """Rows `ix` as a dense float tensor (B x feats)."""
    ix = np.asarray(ix)
    starts, ends = ptr[ix], ptr[ix + 1]
    lens = ends - starts
    sel = np.concatenate([np.arange(s, e) for s, e in zip(starts, ends)]) if len(ix) else np.zeros(0, np.int64)
    r = np.repeat(np.arange(len(ix)), lens)
    x = torch.zeros(len(ix), feats)
    x[torch.from_numpy(r), colsT[sel]] = valsT[sel]
    return x


# ---------------------------------------------------------------- nets (value.cpp Mlp layout)
def mlp(sizes, out):
    layers, prev = [], feats
    for s in sizes:
        layers += [torch.nn.Linear(prev, s), torch.nn.ReLU()]
        prev = s
    layers.append(torch.nn.Linear(prev, out))
    return torch.nn.Sequential(*layers)


def load_net(path, magic, out):
    raw = open(path, "rb").read()
    magics = magic if isinstance(magic, tuple) else (magic,)
    assert raw[:4] in magics, f"{path}: not {' or '.join(m.decode() for m in magics)}"
    fin, nl = struct.unpack_from("<ii", raw, 4)
    assert fin == feats, f"{path}: {fin} inputs, data has {feats}"
    outs = list(struct.unpack_from(f"<{nl}i", raw, 12))
    assert outs[-1] == out, f"{path}: {outs[-1]} outputs, want {out}"
    net = mlp(outs[:-1], out)
    off, prev = 12 + 4 * nl, fin
    for l, o in zip([m for m in net if isinstance(m, torch.nn.Linear)], outs):
        l.weight.data = torch.from_numpy(np.frombuffer(raw, "<f4", o * prev, off).reshape(o, prev).copy())
        off += 4 * o * prev
        l.bias.data = torch.from_numpy(np.frombuffer(raw, "<f4", o, off).copy())
        off += 4 * o
        prev = o
    assert off == len(raw), f"{path}: {len(raw) - off} trailing bytes"
    return net


def sha1(path):
    return hashlib.sha1(open(path, "rb").read()).hexdigest()


def save(net, path, magic, meta, init=None):
    lin = [m for m in net if isinstance(m, torch.nn.Linear)]
    with open(path, "wb") as f:
        f.write(magic)
        f.write(struct.pack("<ii", feats, len(lin)))
        for l in lin:
            f.write(struct.pack("<i", l.out_features))
        for l in lin:
            f.write(l.weight.detach().float().numpy().astype("<f4").tobytes())
            f.write(l.bias.detach().float().numpy().astype("<f4").tobytes())
    meta = {**meta, "sha1": sha1(path), "init": init, "init_sha1": sha1(init) if init else None}
    meta["changed"] = meta["sha1"] != meta["init_sha1"]
    json.dump(meta, open(path + ".json", "w"), indent=1)
    if not meta["changed"]:
        print(f"NO CHANGE: {path} is byte-identical to {init}", flush=True)


hidden = [int(x) for x in args.hidden.split(",") if x]
POLICY_MAGIC = b"SWP3" if XMODE else b"SWP2" if args.hide_hands else b"SWP1"
if args.init_policy and not XMODE:
    init_magic = open(args.init_policy, "rb").read(4)
    if init_magic == b"SWP2" and not args.hide_hands:
        raise SystemExit(f"{args.init_policy} is SWP2 (trained without other hands): pass --hide-hands")
    if init_magic == b"SWP1" and args.hide_hands:
        print(f"note: warm start from SWP1 {args.init_policy}; its weights on the other hands go unused", flush=True)
pol = (load_net(args.init_policy, (b"SWP3",) if XMODE else (b"SWP1", b"SWP2"), POLICY_OUT) if args.init_policy
       else mlp(hidden, POLICY_OUT))
val = load_net(args.init_value, b"SWV1", 1) if args.init_value else mlp(hidden, 1)
popt = torch.optim.Adam(pol.parameters(), lr=args.lr)
vopt = torch.optim.Adam(val.parameters(), lr=args.vlr)
actsT, maskT = torch.from_numpy(acts), torch.from_numpy(mask)
chosenT, rewardT, logp_oldT = torch.from_numpy(chosen), torch.from_numpy(reward), torch.from_numpy(logp_old)


def action_logp(logits, ix):
    """Log-softmax over each row's own actions (at temperature tau), padded slots masked."""
    a = actsT[ix]
    z = torch.gather(logits, 1, a) / args.tau
    z = z.masked_fill(~maskT[ix], float("-inf"))
    return torch.log_softmax(z, dim=1)


def batches(ix, shuffle):
    ix = np.array(ix)
    if shuffle:
        rng.shuffle(ix)
    for s in range(0, len(ix), args.batch):
        yield ix[s: s + args.batch]


def evaluate(ix):
    """Holdout metrics: top-1 vs the recorded action, mean entropy, value loss, explained variance."""
    pol.eval()
    val.eval()
    agree = ent = vloss = 0.0
    preds, targets = [], []
    with torch.no_grad():
        for b in batches(ix, False):
            x = dense(b)
            lp = action_logp(pol(x), b)
            bt = torch.from_numpy(b)
            agree += (lp.argmax(1) == chosenT[bt]).float().sum().item()
            pr = lp.exp()
            ent += -(pr * lp.nan_to_num(neginf=0.0)).sum(1).sum().item()
            v = val(x).squeeze(1)
            vloss += torch.nn.functional.binary_cross_entropy_with_logits(v, rewardT[bt], reduction="sum").item()
            preds.append(torch.sigmoid(v).numpy())
            targets.append(reward[b])
    pol.train()
    val.train()
    pr, tg = np.concatenate(preds), np.concatenate(targets)
    ev = 1 - np.var(tg - pr) / max(1e-9, np.var(tg))
    m = max(1, len(ix))
    return {"top1": round(agree / m, 4), "entropy": round(ent / m, 4), "value_loss": round(vloss / m, 5),
            "value_ev": round(float(ev), 4)}


# Advantages for PPO: the value net BEFORE this update.
adv = None
if args.mode == "ppo":
    with torch.no_grad():
        val.eval()
        vs = np.concatenate([torch.sigmoid(val(dense(b)).squeeze(1)).numpy() for b in batches(np.arange(N), False)])
        val.train()
    adv = reward - vs
    adv = (adv - adv[train_ix].mean()) / max(1e-6, adv[train_ix].std())
    advT = torch.from_numpy(adv.astype(np.float32))
    print(f"advantage from the value net before training: reward mean {reward.mean():.3f}, "
          f"value mean {vs.mean():.3f}", flush=True)

history = []
start = evaluate(hold_ix)
print(f"epoch -1 (start): {start}", flush=True)
history.append({"epoch": -1, **start})
for ep in range(args.epochs):
    t1 = time.time()
    tot = {"ploss": 0.0, "kl": 0.0, "clip": 0.0, "vloss": 0.0, "n": 0}
    for b in batches(train_ix, True):
        x = dense(b)
        bt = torch.from_numpy(b)
        lp = action_logp(pol(x), b)
        lpa = lp.gather(1, chosenT[bt].unsqueeze(1)).squeeze(1)
        if args.mode == "bc":
            ploss = -lpa.mean()
            kl = torch.tensor(0.0)
            clipf = torch.tensor(0.0)
        else:
            ratio = torch.exp(lpa - logp_oldT[bt])
            a = advT[bt]
            surr = torch.min(ratio * a, torch.clamp(ratio, 1 - args.clip, 1 + args.clip) * a)
            pr = lp.exp()
            entropy = -(pr * lp.nan_to_num(neginf=0.0)).sum(1)
            ploss = -(surr.mean() + args.entropy * entropy.mean())
            kl = (logp_oldT[bt] - lpa).mean()
            clipf = ((ratio - 1).abs() > args.clip).float().mean()
        popt.zero_grad()
        ploss.backward()
        torch.nn.utils.clip_grad_norm_(pol.parameters(), 1.0)
        popt.step()
        v = val(x).squeeze(1)
        vl = torch.nn.functional.binary_cross_entropy_with_logits(v, rewardT[bt])
        vopt.zero_grad()
        vl.backward()
        vopt.step()
        k = len(b)
        tot["ploss"] += ploss.item() * k
        tot["kl"] += kl.item() * k
        tot["clip"] += clipf.item() * k
        tot["vloss"] += vl.item() * k
        tot["n"] += k
    m = max(1, tot["n"])
    row = {"epoch": ep, "train_ploss": round(tot["ploss"] / m, 5), "approx_kl": round(tot["kl"] / m, 5),
           "clip_frac": round(tot["clip"] / m, 4), "train_vloss": round(tot["vloss"] / m, 5),
           "seconds": round(time.time() - t1, 1), **evaluate(hold_ix)}
    history.append(row)
    print(f"epoch {ep}: {row}", flush=True)

meta = {"kind": "rl-policy", "mode": args.mode, "data": manifests, "records": int(N), "games": int(len(games)),
        "holdout_games": len(held), "settings": {k: v for k, v in vars(args).items() if k not in ("data", "out")},
        "history": history, "reward_mean": float(reward.mean()), "win_mean": float(win.mean()),
        "records_by_size": {str(k): int((seats == k).sum()) for k in range(3, 8)}, "note": args.note,
        "finished": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "hidden_hands": bool(args.hide_hands),
        "data_views": views}
save(pol, args.out + ".policy.bin", POLICY_MAGIC, meta, args.init_policy)
save(val, args.out + ".value.bin", b"SWV1", {**meta, "kind": "rl-value"}, args.init_value)
print(f"wrote {args.out}.policy.bin and {args.out}.value.bin", flush=True)
