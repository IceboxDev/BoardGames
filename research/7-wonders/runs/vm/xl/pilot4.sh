#!/bin/bash
cd ~/bg-sw7/xl; mkdir -p p4
B=~/bg-sw7/bx6/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin
echo 1000 > /proc/self/oom_score_adj
run() { local name=$1; shift
  nice -n 15 $B xoracle bench n=7 flags=4 edifice=0 pairs=60 seed=1 threads=2 me=oracle field=scholar net=$N out=p4/$name-armada-7p.jsonl "$@" | grep -v '^row' >> p4/$name-armada-7p.txt &
}
run P
run I xiters=400 xworlds=400
run L xscale=8
run M xleaf=2
wait
