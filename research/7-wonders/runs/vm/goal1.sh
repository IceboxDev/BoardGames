#!/bin/bash
# GOAL1: the frozen goal set. Every seat chooses its side (Architects by the table, Strategist by chooseSide).
# b42 = b41 + Olympia paid-while-free pruning. Reporting only; the dealt-sides arm is the old reference.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
nice -n 15 venv/bin/python b42/bench/gate.py GOAL1 --set GOAL1 --goal-report --sw7 b42/build/sw7 --threads 14 \
  --sizes 3,4,5,6,7 --opps arch --primary arch --games 1024 --block 256 --latency-budget 0 \
  --base "$L sides=choose" --add dealt "$L" \
  --note "GOAL1 baseline: live Strategist (b42) vs N-1 Architects, every seat chooses its side; dealt-sides reference arm" > logs/goal1.log 2>&1
date -u +"%F %T done" >> logs/goal1.log
