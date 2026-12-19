#!/bin/bash
# Mason expansion-weights CMA-ES per table size (sw7 xtune, build b48), 2026-12-16.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7/xtune
for n in 3 4 5 6 7; do
  nice -n 15 ../b48/build/sw7 xtune $n 25 14 400 8 $((20261216 + n)) > tune$n.log 2>&1
done
echo finished > done.txt
