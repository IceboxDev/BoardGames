#!/bin/bash
# Stage 3b (2026-12-17 ~10:50 CET). mix30 failed the no-degradation check in the Scholar field
# (36 deals won / 73 lost on the gate's deals, p 0.0005; worse at 3p and 5p), so it is out and its
# held-out run is stopped. Next candidate: more search, nothing else — twice the live passes and
# worlds (3p 400->800, 5p 350->700, 7p 250->500). More search cannot be fitted to one opponent.
# Pre-registered: held-out field = Scholar-X gen030 (x1), seed 903, 400 paired deals per size,
# base v p2x; primary = pooled win, exact two-sided sign test on discordant deals, p < 0.05.
# Then the no-degradation check in the Scholar field on the gate's deals (seed 777, 400 each).
# Build bg-sw7/bx8.
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx8/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
p2x() { case $1 in 3) echo "xiters=800 xworlds=800";; 5) echo "xiters=700 xworlds=700";; 7) echo "xiters=500 xworlds=500";; esac; }
mkdir -p held sch
for upto in 100 200 300 400; do
  for n in 3 5 7; do for name in base p2x; do
    extra=""; [ $name = p2x ] && extra=$(p2x $n)
    nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=903 threads=$TH me=oracle field=scholar \
      net=$N fieldnet=$F $extra out=held/$name-gen030-all-${n}p.jsonl | grep -v '^row' > held/$name-gen030-all-${n}p.txt
    log "$name gen030 all ${n}p at $upto"
  done; done
done
log "heldout p2x finished"
for upto in 200 400; do for n in 3 5 7; do
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=$upto seed=777 threads=$TH me=oracle field=scholar \
    net=$N $(p2x $n) out=sch/p2x-scholar-all-${n}p.jsonl | grep -v '^row' > sch/p2x-scholar-all-${n}p.txt
  log "p2x scholar all ${n}p at $upto"
done; done
log "p2x scholar finished"
