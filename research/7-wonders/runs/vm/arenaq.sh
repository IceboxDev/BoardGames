#!/bin/bash
# usage: arenaq.sh "<name> <args…>" ["<name> <args…>"…] — waits until no arena runs, then runs these together
echo 1000 > /proc/self/oom_score_adj
while pgrep -f "sw7 arena" >/dev/null; do sleep 30; done
for job in "$@"; do SW7BIN=./b26/build/sw7 ./arena.sh $job & done
wait
