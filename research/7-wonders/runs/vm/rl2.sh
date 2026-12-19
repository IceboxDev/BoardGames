#!/bin/bash
# /train-review 2026-12-14 Fix 2a: the self-play RL loop again, every net HIDDEN-HAND (SWP2, b47):
# run1 (b43) read every seat's hand. Same recipe as rl1.sh otherwise, so run2 vs run1 = peeking only.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
mkdir -p rl/run2 && echo 10 > rl/run2/threads
nice -n 15 venv/bin/python b47/train/rl_loop.py rl/run2 --sw7 b47/build/sw7 --python venv/bin/python \
  --train b47/train/rl_train.py --gens 60 --games 20000 --bc-games 40000 --bc-epochs 8 --hide-hands > logs/rl2.log 2>&1
date -u +"%F %T done" >> logs/rl2.log
