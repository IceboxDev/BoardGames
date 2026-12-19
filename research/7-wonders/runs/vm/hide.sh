cd ~/bg-sw7; mkdir -p ladder/hide
P=rl/run1/gen052.policy.bin
for n in 3 4 5 6 7; do
  for f in tuned arch; do
    nice -n 15 b46/build/sw7 arena n=$n set=TR games=8192 threads=4 me=rlpol policy=$P rlhide=1 opp=$f sides=choose diag=0 out=ladder/hide/rlhide-in-$f-n$n.jsonl >/dev/null 2>&1
  done
done
python3 - <<'PY'
import json,glob,math
def load(p):
    r={}
    for l in open(p):
        if '"type":"game"' in l:
            g=json.loads(l); r[g["index"]]=g
    return r
def cell(me,f,n):
    return glob.glob(f"ladder/{me}-in-{f}-n{n}-*.jsonl")[0]
for f in ["tuned","arch"]:
  for n in [3,4,5,6,7]:
    H=load(f"ladder/hide/rlhide-in-{f}-n{n}.jsonl"); B=load(cell(f,f,n)); R=load(cell("rl",f,n))
    idx=sorted(set(H)&set(B)&set(R))
    w=lambda D: 100*sum(D[i]["win"] for i in idx)/len(idx)
    a=sum(1 for i in idx if H[i]["win"] and not B[i]["win"]); b=sum(1 for i in idx if B[i]["win"] and not H[i]["win"])
    z=(a-b)/math.sqrt(a+b)
    print(f"{f}-field n={n}: {f} {w(B):.1f}%  rl(peek) {w(R):.1f}%  rl(hidden) {w(H):.1f}%  hidden vs {f}: {a}/{b} z {z:+.1f}")
PY
