#!/bin/bash
# Search self-play round 1: every seat a 200-pass Strategist (net4 leaves); then train policy + value nets.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
while pgrep -f "sw7 arena" >/dev/null; do sleep 30; done
nice -n 15 ./b26/build/sw7 selfplay games=15000 threads=12 seed=11 iters=200 worlds=50 net=val/net4.bin hybrid=1 out=sp/sp1.bin > sp/gen1.log 2>&1
nice -n 15 ./venv/bin/python b26/train/policy_train.py sp/sp1.bin sp/r1 --epochs 10 --hidden 512,256 --value-mix 0.5 --threads 8 --note "search self-play round 1 (200 passes, net4 leaves)" > sp/train1.log 2>&1
echo done >> sp/train1.log
