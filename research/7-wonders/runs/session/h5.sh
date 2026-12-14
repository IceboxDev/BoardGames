#!/bin/bash
# H5 — wonder side choice. a: Architect's table (one Architect seat chooses);
# b: Strategist chooses (sides=me) and everyone chooses (sides=choose), vs dealt.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
G="nice -n 15 venv/bin/python b38/bench/gate.py"
$G H5a --sw7 b38/build/sw7 --threads 8 --sizes 3,4,5,6,7 --opps arch --games 2000 \
  --base "me=arch" --arm "me=arch sides=me" --latency-budget 0 \
  --note "side table: one Architect seat picks its side by the table, others dealt" > logs/h5a.log 2>&1
$G H5 --sw7 b38/build/sw7 --threads 8 --sizes 3,4,5,6,7 --opps arch --primary arch --games 256 --block 128 --aa 1 \
  --add mine "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=me" \
  --add all "iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin sides=choose" \
  --note "side choice: Strategist alone (mine), every seat (all), vs dealt sides" > logs/h5.log 2>&1
date -u +"%F %T done" >> logs/h5.log
