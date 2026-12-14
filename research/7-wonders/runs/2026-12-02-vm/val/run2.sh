#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
SW7_SOFT=4 nice -n 15 ./b15/build/sw7 valdata 80000 val/v2.bin 2 4 > val/gen2.log 2>&1
nice -n 15 ./venv/bin/python b15/train/value_train.py val/v2.bin val/net2.bin 10 512 256 > val/train2.log 2>&1
echo done >> val/train2.log
