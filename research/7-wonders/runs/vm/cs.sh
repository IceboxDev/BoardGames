#!/bin/bash
# CS: compute scaling of the live search (b42), fair play, judged on margin and wins. 6-7p vs Architects, 256 deals.
# Then 81k iterations on 96 deals at 7p (its own gate, same set, so the base cells are shared).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
L="worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
G="nice -n 15 venv/bin/python b42/bench/gate.py"
$G CS --set G-CS --sw7 b42/build/sw7 --threads 13 --sizes 6,7 --opps arch --primary arch --games 256 --block 256 \
  --no-stop --latency-budget 0 --aa 1 --base "iters=3000 $L" --add it9k "iters=9000 $L" --add it27k "iters=27000 $L" \
  --note "Fix 3: compute scaling 3k/9k/27k (fair play, margin is the read)" > logs/cs.log 2>&1
$G CS81 --set G-CS --sw7 b42/build/sw7 --threads 13 --sizes 7 --opps arch --primary arch --games 96 --block 96 \
  --no-stop --latency-budget 0 --base "iters=3000 $L" --add it81k "iters=81000 $L" \
  --note "Fix 3: 81k iterations at 7p" > logs/cs81.log 2>&1
date -u +"%F %T done" >> logs/cs.log
