#!/bin/bash
# After the RL loop: league L2, the best self-play generation inside the search (b44).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
until grep -q " done" logs/rl1.log; do sleep 120; done
BEST=$(venv/bin/python - <<"PY"
import json
rows=[json.loads(l) for l in open("rl/run1/progress.jsonl") if l.strip()]
best=max(rows,key=lambda r:(sum(c["win_rate"] for c in r["eval"].values()),r["gen"]))
print("rl/run1/gen%03d.policy.bin"%best["gen"])
PY
)
echo "best generation: $BEST" > logs/l2.log
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
nice -n 15 venv/bin/python b44/bench/league.py L2 --sw7 b44/build/sw7 --threads 3 --dir league --sizes 6,7 --games 128 \
  --pools tuned,tunedx,arch --ref live \
  --agent live "$L" --agent prior "$L policy=$BEST puct=1 netcands=1" \
  --agent roll6 "iters=600 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin rollpol=$BEST" \
  --agent polbot "me=rlpol policy=$BEST" --agent tunedbot "me=tuned" \
  --note "Fix 4 in the search: $BEST as PUCT prior + candidates (prior), as the rollouts at equal time (roll6), alone (polbot)" >> logs/l2.log 2>&1
date -u +"%F %T done" >> logs/l2.log
