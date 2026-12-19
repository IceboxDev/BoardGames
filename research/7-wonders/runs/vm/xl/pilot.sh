#!/bin/bash
# pilot: configs x cells, dev seed 1, 40 deals
cd ~/bg-sw7/xl; mkdir -p p1
B=~/bg-sw7/bx4/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin
run() { # name args...
  local name=$1; shift
  ( echo 1000 > /proc/self/oom_score_adj
    for cell in "all 7 0 3" "all 7 0 5" "cities 2 0 7"; do read -r s f e n <<< "$cell"
      nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=40 seed=1 threads=4 me=oracle field=scholar net=$N out=p1/$name-$s-${n}p.jsonl "$@" | grep -v '^row' >> p1/$name-$s-${n}p.txt
    done ) &
}
run A
run C xopp=1 xme=1 xcands=4
run D xopp=1 xme=1 xcands=4 xleaf=-1
run E xopp=1 xme=1 xcands=4 xleaf=-2 xiters=120 xworlds=120
wait
