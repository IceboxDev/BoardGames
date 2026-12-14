#!/bin/bash
# Round R3 data (fix 4): the benchmark distribution, not self-play. One Strategist seat (live search,
# 3000 passes, 1000 worlds, net4) against Architect / tuned Architect at random per seat, 6 and 7 seats;
# only the Strategist decisions are recorded. Runs beside H1 on the 4 spare cores, 16.5 h.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
S="nice -n 15 b29/build/sw7 selfplay iters=3000 worlds=1000 net=val/net4.bin hybrid=1 opp=mix max_hours=16.5 threads=2 games=1000000"
$S n=6 seed=63 game0=0 out=sp/r3n6.bin > sp/genR3n6.log 2>&1 &
$S n=7 seed=73 game0=10000000 out=sp/r3n7.bin > sp/genR3n7.log 2>&1 &
wait
echo done > sp/R3gen.done
