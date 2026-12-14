#!/bin/bash
# usage: arena.sh <name> <sw7 arena args…>  — low priority, first to be OOM-killed; output in arena/<name>.*
echo 1000 > /proc/self/oom_score_adj
name=$1; shift
nice -n 15 ${SW7BIN:-./b20/build/sw7} arena "$@" out=arena/$name.jsonl > arena/$name.log 2>&1
echo "=== exit $?" >> arena/$name.log
