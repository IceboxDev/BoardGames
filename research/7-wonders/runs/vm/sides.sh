#!/bin/bash
# Architect's side table: two passes of paired all-Architect self-play.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
mkdir -p sides
B=b37/build/sw7
nice -n 15 $B sidetable games=3000 threads=8 > sides/pass1.txt 2> sides/pass1.err
nice -n 15 $B sidetable games=3000 threads=8 seed=777 table=sides/pass1.txt > sides/pass2.txt 2> sides/pass2.err
date -u +"%F %T done" >> sides/pass2.err
