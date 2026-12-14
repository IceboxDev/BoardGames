#!/bin/bash
echo 1000 > /proc/self/oom_score_adj
tag=$1; shift
nice -n 15 ./b3/build/sw7 tune "$@" > logs/$tag.log 2>&1
echo "=== done" >> logs/$tag.log
