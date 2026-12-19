#!/bin/bash
# Ladder TR1: Architect < Tuned < Learned (gen052) < Strategist at 3-7p, everyone chooses sides.
# Takes L1's 12 threads: L1 (started early by q1's "done" match) is paused and resumed at the end.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
L1PID=$(pgrep -f "set=L-L1" | head -1)
[ -n "$L1PID" ] && kill -STOP "$L1PID" && echo "paused L1 arena $L1PID"
LAD="nice -n 15 venv/bin/python b45/bench/ladder.py TR1 --sw7 b45/build/sw7 --policy rl/run1/gen052.policy.bin --dir ladder --games-cheap 8192 --games-strat 512"
$LAD --phase cheap --threads 4
$LAD --phase strat --threads 12
[ -n "$L1PID" ] && kill -CONT "$L1PID" && echo "resumed L1 arena $L1PID"
date -u +"%F %T TR1 finished"
