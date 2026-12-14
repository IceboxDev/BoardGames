#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
date -u +"%F %T start" > logs/leaf.log
nice -n 15 b41/build/sw7 leafdata 4000 leaf/bench.bin 9001 6 >> logs/leaf.log 2>&1
nice -n 15 b41/build/sw7 leafbench leaf/bench.bin val/net3.bin val/net4.bin val/net5.bin json=leaf/bench-nets.json >> logs/leaf.log 2>&1
nice -n 15 b41/build/sw7 leafdata 100000 leaf/train.bin 1 6 >> logs/leaf.log 2>&1
date -u +"%F %T done" >> logs/leaf.log
