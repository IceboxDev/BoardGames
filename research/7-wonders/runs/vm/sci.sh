#!/bin/bash
# Replay the H2 base cells vs Architect (G-H2, 6p/7p, deals 0..383) with per-seat score parts.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
for n in 6 7; do
  nice -n 15 b34/build/sw7 arena n=$n set=G-H2 games=384 threads=12 opp=arch iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin out=arena/sci/base-n$n.jsonl | tail -1
done
date -u +"%F %T done"
