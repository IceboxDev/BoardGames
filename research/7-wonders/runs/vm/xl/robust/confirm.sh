#!/bin/bash
# Stage 2 (2026-12-17 04:40 CET): after 50 deals per cell the temperature arms were null pooled
# (t05 11/12, t10 16/15 deals won/lost) and are dropped. mix30 (each opponent move Mason's with
# p 0.3) was picked on deals 0-49; its test is deals 50-399 (not used to pick it), base v mix30
# paired, seed 901, Mason field. Then the no-degradation check: mix30 in the Scholar field on the
# gate's own deals (seed 777, compared with gate/oracle-in-scholar-all-*p.jsonl, live profile,
# which bx7 reproduces bit for bit — see check-base-all-3p).
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx7/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
for upto in 100 150 200 250 300 350 400; do
  for n in 3 5 7; do for a in "base " "mix30 xoppmason=0.3"; do read -r name extra <<< "$a"
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=901 threads=$TH me=oracle field=mason \
      net=$N $extra out=opp/$name-mason-all-${n}p.jsonl | grep -v '^row' > opp/$name-mason-all-${n}p.txt
    log "$name mason all ${n}p at $upto"
  done; done
done
mkdir -p sch
for upto in 200 400 600; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N xoppmason=0.3 out=sch/mix30-scholar-all-${n}p.jsonl | grep -v '^row' > sch/mix30-scholar-all-${n}p.txt
  log "mix30 scholar all ${n}p at $upto"
done; done
log "confirm finished"
