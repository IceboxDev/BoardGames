#!/bin/bash
# Deal 7p/326 (Olympia): the guild plan, with the net (guild) and without (guildr), 6 search seeds each.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7; rm -rf arena/g326; mkdir -p arena/g326
C="n=7 set=G-H2 opp=arch iters=3000 worlds=1000 endgame=3 threads=1 games=999 diag=0 only=326 self=guild"
for k in 0 1 2 3 4 5; do
  nice -n 15 b39/build/sw7 arena $C hybrid=1 net=val/net4.bin sseed=$k out=arena/g326/guild-s$k.jsonl > /dev/null 2>&1 &
  nice -n 15 b39/build/sw7 arena $C hybrid=0 sseed=$k out=arena/g326/guildr-s$k.jsonl > /dev/null 2>&1 &
done
wait
date -u +"%F %T done" > arena/g326/done
