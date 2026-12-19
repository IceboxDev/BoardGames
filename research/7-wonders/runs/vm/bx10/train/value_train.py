"""Train the 7 Wonders value net (cpp/seven-wonders/src/value.cpp) on `sw7 valdata` records.

usage: python value_train.py <data.bin> <out.bin> [--epochs N] [--hidden 512,256]
                             [--test test.bin] [--seed 1] [--note "..."]

- The holdout is split BY GAME (format 2 records carry their game number), so
  no position of a held-out game — no other seat's view of it, no other point
  of it — is trained on. Format 1 files (no game column) fall back to a split
  by record, and say so.
- The weights saved are the epoch with the lowest holdout loss, not the last.
- `--test`: a fixed file (ideally many play-outs per label, `valdata ... soft=64`)
  scored after training: loss against its averaged labels and a calibration
  table. Use the same test file for every net, so their numbers compare.
- `--leafbench FILE` (a `sw7 leafdata` file): every epoch is also scored on the
  value net's real job — hybrid-leaf positions labelled by the no-net search's
  play-out (brier against a constant, within-decision correlation, regret), by
  table size and Age. `--select leafbench` keeps the epoch with the lowest 6-7p
  leaf brier instead of the lowest holdout loss (holdout loss only measures how
  well the net imitates its own labels).
- `<out>.json` beside the weights: data path/size/hash, format, split, seeds,
  every epoch's losses (and leaf scores), the best epoch, the test result, the
  note, and `data.labels`: the data file's own manifest (`<data>.json`, written
  by sw7 valdata / leafdata) saying how its positions were played and what its
  labels mean.
Writes the "SWV1" weights file the C++ ValueNet loads. CPU only.
"""
import argparse
import hashlib
import json
import os
import struct
import time

import numpy as np
import torch

p = argparse.ArgumentParser()
p.add_argument("data")
p.add_argument("out")
p.add_argument("--epochs", type=int, default=8)
p.add_argument("--hidden", default="512,256")
p.add_argument("--test")
p.add_argument("--seed", type=int, default=1)
p.add_argument("--threads", type=int, default=8)
p.add_argument("--note", default="")
p.add_argument("--init", help="start from these SWV1 weights (fine-tune; --hidden must match)")
p.add_argument("--lr", type=float, default=1e-3)
p.add_argument("--leafbench", help="sw7 leafdata file scored every epoch (the net's job as a hybrid leaf)")
p.add_argument("--select", choices=["holdout", "leafbench"], default="holdout",
               help="which score keeps an epoch (leafbench: lowest 6-7p leaf brier)")
args = p.parse_args()
torch.set_num_threads(args.threads)
torch.manual_seed(args.seed)


def read(path):
    """Features (float16 tensor), win targets, game ids (or None), format, feature count."""
    head = np.fromfile(path, dtype=np.int32, count=3)
    if head[0] == 0x32575644:  # "DVW2"
        feats, extra, offset, fmt = int(head[1]), int(head[2]), 12, 2
    elif head[0] == 0x53575644:  # format 1: features, win, margin
        feats, extra, offset, fmt = int(head[1]), 2, 8, 1
    else:
        raise SystemExit(f"{path}: not a valdata file")
    rows = np.memmap(path, dtype=np.float32, mode="r", offset=offset).reshape(-1, feats + extra)
    n = rows.shape[0]
    X = torch.empty((n, feats), dtype=torch.float16)
    y = torch.empty(n, dtype=torch.float32)
    g = torch.empty(n, dtype=torch.int64) if fmt == 2 else None
    for i in range(0, n, 200_000):
        chunk = np.asarray(rows[i : i + 200_000])
        X[i : i + len(chunk)] = torch.from_numpy(chunk[:, :feats].astype(np.float16))
        y[i : i + len(chunk)] = torch.from_numpy(chunk[:, feats].copy())
        if g is not None:
            g[i : i + len(chunk)] = torch.from_numpy(chunk[:, feats + 2].astype(np.int64))
    return X, y, g, fmt, feats


def file_hash(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        h.update(f.read(1 << 20))
    h.update(str(os.path.getsize(path)).encode())
    return h.hexdigest()[:16]


LEAF_COLS = 7  # win, margin, game, group, decision Age, Architect rank, table size (cli/leaf.cpp)


def read_leaf(path):
    """A sw7 leafdata file: features, then win/margin/group/age/rank/n per leaf."""
    head = np.fromfile(path, dtype=np.int32, count=3)
    if head[0] != 0x32575644 or head[2] != LEAF_COLS:
        raise SystemExit(f"{path}: not a leaf file (format 2 with {LEAF_COLS} columns)")
    f = int(head[1])
    rows = np.memmap(path, dtype=np.float32, mode="r", offset=12).reshape(-1, f + LEAF_COLS)
    c = np.asarray(rows[:, f:])
    X = torch.from_numpy(np.asarray(rows[:, :f]).astype(np.float16))
    return {"X": X, "feats": f, "win": c[:, 0].astype(np.float64), "margin": c[:, 1].astype(np.float64),
            "group": c[:, 3].astype(np.int64), "age": c[:, 4].astype(np.int64), "rank": c[:, 5].astype(np.int64),
            "n": c[:, 6].astype(np.int64)}


def leaf_scores(L, pred):
    """Per bucket (table size or '67', decision Age): brier vs a constant, mean
    within-decision correlation with the leaf reward, regret of the net's first
    choice (best reward in the group minus the chosen one's), Architect's and a
    random pick's regret, and how often the net's choice is a best one."""
    rew = L["win"] + 0.002 * L["margin"]
    grp = L["group"]
    starts = np.flatnonzero(np.r_[True, grp[1:] != grp[:-1]])
    sid = np.repeat(np.arange(len(starts)), np.diff(np.r_[starts, len(grp)]))
    cnt = np.bincount(sid).astype(np.float64)
    best = np.maximum.reduceat(rew, starts)
    first = np.lexsort((-pred, sid))  # per group, the net's top choice comes first
    head = first[np.r_[True, sid[first][1:] != sid[first][:-1]]]
    chosen = rew[head]
    arch = np.full(len(starts), np.nan)
    arch[sid[L["rank"] == 0]] = rew[L["rank"] == 0]
    mean_r = np.add.reduceat(rew, starts) / cnt
    mp, mr = (np.add.reduceat(pred, starts) / cnt)[sid], mean_r[sid]
    dp, dr = pred - mp, rew - mr
    cov, vp, vr = (np.add.reduceat(v, starts) for v in (dp * dr, dp * dp, dr * dr))
    ok = (cnt >= 3) & (vp > 0) & (vr > 0)
    corr = np.where(ok, cov / np.sqrt(np.where(ok, vp * vr, 1)), np.nan)
    gn, gage = L["n"][starts], L["age"][starts]
    out = {}
    for key, gm in [(f"{n}:{a}", (gn == n) & (gage == a)) for n in range(3, 8) for a in (1, 2)] + \
                   [(f"67:{a}", (gn >= 6) & (gage == a)) for a in (1, 2)] + [("67", gn >= 6), ("all", gn > 0)]:
        if not gm.any():
            continue
        lm = gm[sid]
        yv, pv = L["win"][lm], pred[lm]
        brier, const = float(np.mean((pv - yv) ** 2)), float(np.var(yv))
        out[key] = {"leaves": int(lm.sum()), "groups": int(gm.sum()), "brier": round(brier, 5),
                    "brier_const": round(const, 5), "skill": round(1 - brier / const, 4) if const > 0 else 0.0,
                    "corr": round(float(np.nanmean(corr[gm])), 4) if np.isfinite(corr[gm]).any() else None,
                    "regret": round(float(np.mean(best[gm] - chosen[gm])), 5),
                    "regret_arch": round(float(np.nanmean(best[gm] - arch[gm])), 5),
                    "regret_random": round(float(np.mean(best[gm] - mean_r[gm])), 5),
                    "top1": round(float(np.mean(chosen[gm] >= best[gm] - 1e-9)), 4)}
    return out


X, y, games, fmt, feats = read(args.data)
data_manifest = None
if os.path.exists(args.data + ".json"):
    with open(args.data + ".json") as mf:
        data_manifest = json.load(mf)
else:
    print(f"note: {args.data}.json missing: the net's report cannot say how its labels were made", flush=True)
n = len(y)
gen = torch.Generator().manual_seed(args.seed)
if games is not None:
    ids = torch.unique(games)
    held = ids[torch.randperm(len(ids), generator=gen)[: max(1, len(ids) // 20)]]
    mask = torch.isin(games, held)
    hold = torch.nonzero(mask).squeeze(1)
    train = torch.nonzero(~mask).squeeze(1)
    split = f"by game: {len(held)} of {len(ids)} games held out"
else:
    perm = torch.randperm(n, generator=gen)
    hold, train = perm[: n // 20], perm[n // 20 :]
    split = "by record (format 1 has no game column — positions of one game can sit on both sides)"
print(f"{n} records, {feats} features, base win rate {y.mean():.3f}; holdout {split}", flush=True)

sizes = [int(s) for s in args.hidden.split(",")]
layers, prev = [], feats
for s in sizes:
    layers += [torch.nn.Linear(prev, s), torch.nn.ReLU()]
    prev = s
layers.append(torch.nn.Linear(prev, 1))
model = torch.nn.Sequential(*layers)


def load_swv1(path):
    """Copy an SWV1 file's weights into `model` (same shapes or it raises)."""
    raw = open(path, "rb").read()
    assert raw[:4] == b"SWV1", f"{path}: not SWV1"
    fin, nl = struct.unpack_from("<ii", raw, 4)
    outs = struct.unpack_from(f"<{nl}i", raw, 12)
    off, prev = 12 + 4 * nl, fin
    lin = [m for m in model if isinstance(m, torch.nn.Linear)]
    assert fin == feats and len(lin) == nl and [l.out_features for l in lin] == list(outs), "shape mismatch"
    for l, o in zip(lin, outs):
        w = np.frombuffer(raw, "<f4", o * prev, off).reshape(o, prev)
        off += 4 * o * prev
        b = np.frombuffer(raw, "<f4", o, off)
        off += 4 * o
        with torch.no_grad():
            l.weight.copy_(torch.from_numpy(w.copy()))
            l.bias.copy_(torch.from_numpy(b.copy()))
        prev = o


if args.init:
    load_swv1(args.init)
leaf = None
if args.leafbench:
    leaf = read_leaf(args.leafbench)
    assert leaf["feats"] == feats, "leaf file has different features"
    print(f"leafbench {args.leafbench}: {len(leaf['win'])} leaves", flush=True)
if args.select == "leafbench" and leaf is None:
    raise SystemExit("--select leafbench needs --leafbench")


def leaf_eval():
    """This epoch's leaf scores (None without --leafbench)."""
    if leaf is None:
        return None
    model.eval()
    with torch.no_grad():
        pr = torch.cat([torch.sigmoid(model(leaf["X"][i : i + 65536].float()).squeeze(1))
                        for i in range(0, len(leaf["win"]), 65536)]).double().numpy()
    model.train()
    return leaf_scores(leaf, pr)


def selection_score(hl, ls):
    return ls["67"]["brier"] if args.select == "leafbench" else hl


def leaf_line(ls):
    if not ls:
        return ""
    a, b = ls.get("67:1", {}), ls.get("67:2", {})
    return (f"  | 6-7p leaf brier {ls['67']['brier']:.4f} (const {ls['67']['brier_const']:.4f}),"
            f" corr I {a.get('corr')} II {b.get('corr')}, regret I {a.get('regret', 0):.4f} II {b.get('regret', 0):.4f}")
opt = torch.optim.Adam(model.parameters(), lr=args.lr, weight_decay=1e-6)
lossf = torch.nn.BCEWithLogitsLoss()
B = 4096


def evaluate(Xe, ye, idx=None):
    model.eval()
    tot, cnt = 0.0, 0
    preds = []
    with torch.no_grad():
        rng = idx if idx is not None else torch.arange(len(ye))
        for i in range(0, len(rng), 65536):
            j = rng[i : i + 65536]
            out = model(Xe[j].float()).squeeze(1)
            tot += lossf(out, ye[j]).item() * len(j)
            cnt += len(j)
            preds.append(torch.sigmoid(out))
    model.train()
    return tot / max(cnt, 1), torch.cat(preds) if preds else torch.empty(0)


history, best_loss, best_score, best_epoch, best_state = [], float("inf"), float("inf"), -1, None
t0 = time.time()
if args.init:
    # Epoch -1 = the initial weights unchanged: training must beat them to be kept.
    hl, _ = evaluate(X, y, hold)
    ls = leaf_eval()
    best_score, best_loss = selection_score(hl, ls), hl
    best_state = {k: v.clone() for k, v in model.state_dict().items()}
    history.append({"epoch": -1, "holdout_loss": round(hl, 5), "lr": 0, **({"leaf": ls} if ls else {})})
    print(f"epoch -1 (init {args.init}): holdout loss {hl:.4f}{leaf_line(ls)}", flush=True)
for ep in range(args.epochs):
    order = train[torch.randperm(len(train), generator=gen)]
    for i in range(0, len(order), B):
        idx = order[i : i + B]
        loss = lossf(model(X[idx].float()).squeeze(1), y[idx])
        opt.zero_grad()
        loss.backward()
        opt.step()
    if ep == args.epochs - 3:
        for grp in opt.param_groups:
            grp["lr"] = args.lr * 0.3
    hl, _ = evaluate(X, y, hold)
    ls = leaf_eval()
    history.append({"epoch": ep, "holdout_loss": round(hl, 5), "lr": opt.param_groups[0]["lr"],
                    **({"leaf": ls} if ls else {})})
    marker = ""
    sc = selection_score(hl, ls)
    if sc < best_score:
        best_score, best_loss, best_epoch = sc, hl, ep
        best_state = {k: v.clone() for k, v in model.state_dict().items()}
        marker = "  (best)"
    print(f"epoch {ep}: holdout loss {hl:.4f}{leaf_line(ls)}{marker}", flush=True)
model.load_state_dict(best_state)
if best_epoch == -1:
    print(f"WARNING: KEPT THE INITIAL WEIGHTS ({args.init}): no epoch beat them on {args.select};"
          " this file is that net, not a new one", flush=True)
final_leaf = leaf_eval()

test = None
if args.test:
    Xt, yt, _, _, ft = read(args.test)
    assert ft == feats, "test file has different features"
    tl, pt = evaluate(Xt, yt)
    buckets = []
    for lo in [i / 10 for i in range(10)]:
        m = (pt >= lo) & (pt < lo + 0.1)
        if m.sum() > 0:
            buckets.append({"pred": round(lo + 0.05, 2), "n": int(m.sum()), "actual": round(float(yt[m].mean()), 4)})
    test = {"path": args.test, "hash": file_hash(args.test), "records": len(yt), "loss": round(tl, 5),
            "calibration": buckets}
    print(f"test {args.test}: loss {tl:.4f} on {len(yt)} records", flush=True)
    for b in buckets:
        print(f"  predicted ~{b['pred']:.2f}: actual {b['actual']:.3f} ({b['n']})")

lin = [m for m in model if isinstance(m, torch.nn.Linear)]
with open(args.out, "wb") as f:
    f.write(b"SWV1")
    f.write(struct.pack("<ii", feats, len(lin)))
    for l in lin:
        f.write(struct.pack("<i", l.out_features))
    for l in lin:
        f.write(l.weight.detach().float().numpy().astype("<f4").tobytes())
        f.write(l.bias.detach().float().numpy().astype("<f4").tobytes())
meta = {
    "data": {"path": args.data, "hash": file_hash(args.data), "records": n, "format": fmt, "features": feats,
             "labels": data_manifest},
    "split": split, "seed": args.seed, "init": args.init, "lr": args.lr, "hidden": sizes, "epochs": args.epochs, "history": history,
    "best_epoch": best_epoch, "best_holdout_loss": round(best_loss, 5), "select": args.select,
    "kept_initial": best_epoch == -1, "test": test, "note": args.note,
    "leafbench": {"path": args.leafbench, "hash": file_hash(args.leafbench), "scores": final_leaf} if leaf else None,
    "seconds": round(time.time() - t0),
}
with open(args.out + ".json", "w") as f:
    json.dump(meta, f, indent=1)
print(f"wrote {args.out} (epoch {best_epoch}, holdout {best_loss:.4f}) and {args.out}.json")
