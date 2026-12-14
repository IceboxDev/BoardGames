#!/bin/bash
# Confirm R2 on fresh deals (G-R2c, 256 per cell, 6-7 seats): the R2 policy (gate polR2: 627 -> 675, p 0.0077),
# the R2 value net (valR2: margin +0.68 [+0.16, +1.20]) and both together.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
P="iters=3000 worlds=1000 hybrid=1 endgame=3"
G="nice -n 15 ./venv/bin/python b28/bench/gate.py --sw7 b28/build/sw7 --set G-R2c --games 256 --sizes 6,7 --opps arch,tuned --threads 12"
$G polR2c --arm "$P net=val/net4.bin policy=sp/r2p4.policy.bin puct=1 netcands=1" --note "confirm R2 policy" > sp/gatePolR2c.log 2>&1
$G bothR2c --arm "$P net=sp/r2ft.value.bin policy=sp/r2p4.policy.bin puct=1 netcands=1" --note "R2 policy + R2 value" > sp/gateBothR2c.log 2>&1
$G valR2c --arm "$P net=sp/r2ft.value.bin" --note "confirm R2 value net" > sp/gateValR2c.log 2>&1
echo done > sp/R2c.done
