#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
nice -n 15 ./b13/build/sw7 valdata 95000 val/v1.bin 1 4 > val/gen.log 2>&1
nice -n 15 ./venv/bin/python b13/train/value_train.py val/v1.bin val/net1.bin 8 256 128 > val/train.log 2>&1
echo done >> val/train.log
