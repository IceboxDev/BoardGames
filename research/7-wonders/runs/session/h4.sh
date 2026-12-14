#!/bin/bash
# H4 — plan portfolio at the root (Fix 3), paired against live, 5/6/7p.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 venv/bin/python b36/bench/gate.py H4 --sw7 b36/build/sw7 --threads 14 \
  --sizes 5,6,7 --opps arch,tuned --primary arch --games 128 --block 64 --aa 2 \
  --add p3 "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin plans=arch,mil,deny piters=3000" \
  --add p3e "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin plans=arch,mil,deny piters=1000" \
  --add p3r "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin plans=arch,mil,deny piters=3000 prollout=1" \
  --note "Fix 3: plan portfolio (arch,mil,deny) — full, equal-compute, rollout-only plans" > logs/h4.log 2>&1
date -u +"%F %T done" >> logs/h4.log
