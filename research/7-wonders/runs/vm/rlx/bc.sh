#!/bin/bash
# BC data for Scholar-X: TS Mason in every seat, 12 shards x 700 games (ai/learned/x-gen.ts bundle).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7/rlx
for s in $(seq 0 11); do
  nice -n 15 node x-gen.mjs --games 700 --first $((s*700)) --seed 1 --out bc/bc-$s.rld > bc/bc-$s.log 2>&1 &
done
wait
echo done > bc/DONE
