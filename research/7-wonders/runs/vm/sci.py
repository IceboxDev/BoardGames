import json, glob, os
def load(p): return {r["index"]: r for r in map(json.loads, open(p)) if r["type"] == "game"}
def mean(x): return sum(x) / max(1, len(x))
for n in (6, 7):
    p = f"arena/sci/base-n{n}.jsonl"
    S = load(p)
    if len(S) < 384:
        print(f"n={n}: replay {len(S)}/384 so far"); 
    orig = {}
    for f in glob.glob(f"gate/base/7f15273571-G-H2-n{n}-arch-b*x128.jsonl"):
        orig.update({i: r["scores"] for i, r in load(f).items()})
    arch = [g["parts"][i][6] for g in S.values() for i, o in enumerate(g["opponents"]) if o == "arch"]
    me = [g["parts"][g["seat"]][6] for g in S.values()]
    wins = [g for g in S.values() if g["win"]]
    loss = [g for g in S.values() if not g["win"]]
    same = sum(orig.get(i) == g["scores"] for i, g in S.items())
    hig = sum(any(g["parts"][i][6] >= 48 for i, o in enumerate(g["opponents"]) if o == "arch") for g in S.values())
    print(f"n={n} games {len(S)} replay identical {same}; arch sci>=48 {sum(x>=48 for x in arch)}/{len(arch)} in {hig} games; arch sci mean {mean(arch):.1f}")
    print(f"  Strategist sci mean {mean(me):.1f}, >=30 {sum(x>=30 for x in me)}, >=48 {sum(x>=48 for x in me)}; in wins {mean([g['parts'][g['seat']][6] for g in wins]):.1f}, losses {mean([g['parts'][g['seat']][6] for g in loss]):.1f}")
    top = [max((i for i in range(n) if i != g["seat"]), key=lambda i: g["scores"][i]) for g in loss]
    print(f"  losses {len(loss)}: winning Architect science mean {mean([g['parts'][w][6] for g, w in zip(loss, top)]):.1f}, military {mean([g['parts'][w][0] for g, w in zip(loss, top)]):.1f}, margin median {sorted(g['margin'] for g in loss)[len(loss)//2] if loss else 0}")
    bots = {m: load(f"arena/sci/me-{m}-n{n}.jsonl") for m in ("sciarch", "sci", "arch") if os.path.exists(f"arena/sci/me-{m}-n{n}.jsonl")}
    for m, B in bots.items():
        print(f"  me={m}: wins {sum(b['win'] for b in B.values())}, rescues {sum(B[i]['win'] and not S[i]['win'] for i in S if i in B)}")
    print(f"  Strategist losses won by some bot: {sum(any(B[g['index']]['win'] for B in bots.values()) for g in loss)} of {len(loss)}")
