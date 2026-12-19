#!/bin/bash
# /train-review 2026-12-14 Fix 3 step 1: the search-distilled policy (r3p4 recipe: R2 self-play +
# R3 bot games, visits^4) retrained HIDDEN-HAND (b47 policy_train --hide-hands -> SWP2). r3p4 / r2p4
# (live-r2's prior) read every hand of the world they were shown.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 venv/bin/python b47/train/policy_train.py sp/r2n6.bin sp/r2n7.bin sp/r3n6.bin sp/r3n7.bin sp/h3p4 \
  --target power:4 --policy-epochs 12 --policy-lr 3e-4 --no-value --hide-hands --threads 4 \
  --note "Fix 3: r3p4's data and target, hidden hands (SWP2), from scratch" > logs/fix3p.log 2>&1
date -u +"%F %T done" >> logs/fix3p.log
