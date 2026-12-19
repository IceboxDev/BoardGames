#!/bin/bash
cd ~/bg-sw7/xl; mkdir -p p2
B=~/bg-sw7/bx5/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin
cp -n p1/D-all-3p.jsonl p2/ 2>/dev/null
run() { local name=$1; shift
  ( echo 1000 > /proc/self/oom_score_adj
    for cell in "all 7 0 3" "armada 4 0 5" "all 7 0 5" "cities 2 0 7"; do read -r s f e n <<< "$cell"
      nice -n 15 $B xoracle bench n=$n flags=$f edifice=$e pairs=40 seed=1 threads=4 me=oracle field=scholar net=$N out=p2/$name-$s-${n}p.jsonl "$@" | grep -v '^row' >> p2/$name-$s-${n}p.txt
    done ) &
}
D="xopp=1 xme=1 xcands=4 xleaf=-1"
run D $D
run P $D xpuct=1
run K $D cands=4 tcands=4
run G xopp=1 xme=1 xcands=4 xleaf=-2 xiters=150 xworlds=150
wait
