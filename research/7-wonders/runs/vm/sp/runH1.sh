#!/bin/bash
# Headroom batch H1 (review 2026-12-07, fix 1 + A/A from fix 2): where do 6-7p losses come from?
# One fresh set (G-H1), 256 deals per cell, 6-7 seats vs arch and tuned, decision on wins, Holm across arms.
#   aa      live + sseed=1          noise floor (should be NULL)
#   it9k    9000 passes             more search in one tree
#   peek2   true hands (benchmark)  information ceiling
#   mw05    margin weight 0.05      reward with more spread
#   punif   PUCT, uniform prior     the selection rule alone (Architect candidates)
#   pr2     PUCT, R2 policy prior   what the policy learned (Architect candidates)
#   roots3  3 x 3000-pass trees     same compute as it9k, as independent searches
#   mw02    margin weight 0.02
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
L="iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin"
nice -n 15 ./venv/bin/python b29/bench/gate.py H1 --sw7 b29/build/sw7 --sizes 6,7 --opps arch,tuned --games 256 --threads 12 \
  --add aa "$L sseed=1" \
  --add it9k "iters=9000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin" \
  --add peek2 "$L peek=2" \
  --add mw05 "$L mw=0.05" \
  --add punif "$L puct=1 netcands=0 policy=sp/uniform.policy.bin" \
  --add pr2 "$L puct=1 netcands=0 policy=sp/r2p4.policy.bin" \
  --add roots3 "$L roots=3" \
  --add mw02 "$L mw=0.02" \
  --note "headroom: noise floor, search, information, reward, prior" > sp/gateH1.log 2>&1
echo done > sp/H1.done
