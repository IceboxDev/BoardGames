#!/bin/bash
# Scholar-X (SWP3) self-play: bx2, gen000 = clone of C++ Mason (12k games), PPO gens of 8000 games,
# league gen000 + last 4 gens + Mason; eval vs gen000 / prev / Mason (xeval, 400 pairs).
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7/rlx
exec nice -n 15 ~/bg-sw7/venv/bin/python -u ../bx2/train/rlx_loop.py x1 --sw7 ../bx2/build/sw7   --python ~/bg-sw7/venv/bin/python --train ../bx2/train/rl_train.py --gens 60 --games 8000 --eval-games 400
