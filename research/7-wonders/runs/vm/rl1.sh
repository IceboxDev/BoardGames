#!/bin/bash
# Fix 4: league self-play RL of a policy (b43). gen000 = clone of the tuned Architect, then PPO generations.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 venv/bin/python b43/train/rl_loop.py rl/run1 --sw7 b43/build/sw7 --python venv/bin/python \
  --train b43/train/rl_train.py --gens 60 --games 20000 --bc-games 40000 --bc-epochs 8 > logs/rl1.log 2>&1
date -u +"%F %T done" >> logs/rl1.log
