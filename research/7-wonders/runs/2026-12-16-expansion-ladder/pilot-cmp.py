import json,sys,glob,math,os,collections
d=sys.argv[1]; base=sys.argv[2] if len(sys.argv)>2 else "A"
files=glob.glob(f"{d}/*.jsonl")
data=collections.defaultdict(dict)
for f in files:
    name,rest=os.path.basename(f)[:-6].split("-",1)
    for l in open(f):
        if l.startswith("{"):
            r=json.loads(l); data[(name,rest)][r["d"]]=r
def ci(xs):
    n=len(xs); m=sum(xs)/n if n else 0
    if n<2: return m,0
    v=sum((x-m)**2 for x in xs)/(n-1); return m,1.96*math.sqrt(v/n)
cells=sorted(set(r for _,r in data))
names=sorted(set(n for n,_ in data))
for c in cells:
    print("==",c)
    for n in names:
        rows=data.get((n,c),{})
        if not rows: continue
        k=len(rows); w=ci([r["win"]-r["bwin"] for r in rows.values()]); m=ci([r["margin"]-r["bmargin"] for r in rows.values()])
        sp=sum(r["secs"] for r in rows.values())/max(1,sum(r["moves"] for r in rows.values())); mx=max(r["maxs"] for r in rows.values())
        line=f"  {n:4s} k={k:3d} win {100*sum(r['win'] for r in rows.values())/k:5.1f}% field {100*sum(r['bwin'] for r in rows.values())/k:5.1f}%  Δwin {100*w[0]:+5.1f}±{100*w[1]:4.1f}  Δmar {m[0]:+6.2f}±{m[1]:5.2f}  {sp:.2f}s/mv max {mx:.1f}"
        if n!=base and (base,c) in data:
            common=[k2 for k2 in rows if k2 in data[(base,c)]]
            if common:
                dm=ci([rows[k2]["margin"]-data[(base,c)][k2]["margin"] for k2 in common])
                dw=ci([rows[k2]["win"]-data[(base,c)][k2]["win"] for k2 in common])
                line+=f" | vs {base}: Δwin {100*dw[0]:+5.1f}±{100*dw[1]:4.1f} Δmar {dm[0]:+6.2f}±{dm[1]:5.2f} (n={len(common)})"
        print(line)
