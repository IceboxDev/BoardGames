#!/bin/bash
# Confirm the promoted visits^4 policy (gate polP4: pooled 591 -> 634 of 768, p 0.0009; 7p vs arch 80 -> 101)
# on fresh deals at 6 and 7 seats (set G-F1c, 256 per cell), then the one-hot policy on the same deals.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
P="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin puct=1 netcands=1"
G="nice -n 15 ./venv/bin/python b28/bench/gate.py --sw7 b28/build/sw7 --set G-F1c --games 256 --sizes 6,7 --opps arch,tuned --threads 12"
$G polP4-big --arm "$P policy=sp/f1p4.policy.bin" --note "confirm visits^4 policy at 6-7 seats on fresh deals" > sp/gatePolP4big.log 2>&1
$G polOH-big --arm "$P policy=sp/f1oh.policy.bin" --note "confirm one-hot policy at 6-7 seats on fresh deals" > sp/gatePolOHbig.log 2>&1
echo done > sp/F1c.done
