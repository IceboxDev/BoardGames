import json,sys
for f in sys.argv[1:]:
    for l in open(f):
        r=json.loads(l)
        if r.get("type")!="game" or r["win"] or r["seat"]!=0: continue
        sc=r["scores"]; rank=1+sum(s>sc[0] for s in sc)
        print(r["n"],r["index"],r["seed"],"ed" if r["edifice"] else "  ","rank",rank,"of",r["n"],"me",r["me"],"best",r["best_other"],"scores",sc)
