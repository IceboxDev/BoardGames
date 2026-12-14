import json,sys,glob
for f in sys.argv[1:]:
    g=[json.loads(l) for l in open(f) if '"type":"game"' in l]
    sci=[r["parts"][r["seat"]][6] for r in g]; mil=[r["parts"][r["seat"]][0] for r in g]
    w=sum(r["win"] for r in g)
    print(f"{f.split('/')[-1]:22s} n={len(g):3d} win={w:3d} sci_mean={sum(sci)/len(sci):5.1f} sci>=30={sum(s>=30 for s in sci):3d} sci>=48={sum(s>=48 for s in sci):3d} mil_mean={sum(mil)/len(mil):5.1f} offarch={sum(r['off_arch'] for r in g)/max(1,sum(r['decisions'] for r in g)):.2f}")
