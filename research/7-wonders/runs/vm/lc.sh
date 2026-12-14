#!/bin/bash
# Leaf calibration: net4 value at each hybrid-leaf Age boundary vs real all-Architect outcome and 16 noisy play-outs.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
for n in 7 6 5 4; do
  nice -n 15 b40/build/sw7 arena n=$n set=LC1 opp=arch iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin \
    threads=6 games=64 diag=0 leafcal=16 trace=arena/lc/lc-$n.jsonl out=arena/lc/g-$n.jsonl > /dev/null 2>&1
done
date -u +"%F %T done" > arena/lc/done
