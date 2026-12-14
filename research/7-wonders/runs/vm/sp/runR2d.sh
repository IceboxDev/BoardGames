#!/bin/bash
# After R2c: is "R2 policy + R2 value" (bothR2c: 633 -> 681 of 1024 at 6-7p, p 0.0107) safe at 3-5 seats?
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
while [ ! -f sp/R2c.done ]; do sleep 60; done
P="iters=3000 worlds=1000 hybrid=1 endgame=3"
nice -n 15 ./venv/bin/python b28/bench/gate.py --sw7 b28/build/sw7 --set G-R2d --games 128 --sizes 3,4,5 --opps arch,tuned --threads 12 \
  bothR2d --arm "$P net=sp/r2ft.value.bin policy=sp/r2p4.policy.bin puct=1 netcands=1" --note "R2 policy + value at 3-5 seats" > sp/gateBothR2d.log 2>&1
echo done > sp/R2d.done
