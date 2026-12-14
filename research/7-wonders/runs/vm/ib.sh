#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
for n in 6 7; do
  nice -n 19 b33/build/sw7 inferbench n=$n games=16 worlds=24 threads=3 set=IB1 v=32:200:0 v=8:50:0 v=2:20:0 v=32:200:2000 > ib/ib1-n$n.txt
done
