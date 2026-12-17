# Paired comparison of variants vs the same opponent on the same seeds, from --out jsonl files.
import json, sys, math, collections
def load(path):
    by = collections.defaultdict(list)
    for line in open(path):
        r = json.loads(line)
        n = r["n"]; t = r["totals"]; swap = r["swap"]
        isA = [((i % 2 == 0) != swap) for i in range(n)]
        a = [x for x, f in zip(t, isA) if f]; b = [x for x, f in zip(t, isA) if not f]
        by[(r["setup"], n, r["seed"])].append(sum(a)/len(a) - sum(b)/len(b))
    return {k: sum(v)/len(v) for k, v in by.items() if len(v) == 2}
base = load(sys.argv[1])
for p in sys.argv[2:]:
    v = load(p); keys = sorted(set(base) & set(v))
    d = [v[k] - base[k] for k in keys]
    m = sum(d)/len(d); sd = math.sqrt(sum((x-m)**2 for x in d)/max(1,len(d)-1))
    print(f"{p}: n={len(d)} Δmargin {m:+.2f} ± {1.96*sd/math.sqrt(len(d)):.2f}")
