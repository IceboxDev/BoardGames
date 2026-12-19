#!/bin/bash
# Stage 6, pre-registered 2026-12-17 ~18:50 CET before any game.
# adapt3 abandoned at 200 deals per size (69/66 pooled, p 0.86): no claim made from it.
# Both opponent-model ideas are null, so this screens the expansion search's own settings, which
# were chosen on 40 deals each (runs/2026-12-16-expansion-ladder: P = xpuct 1, xcands 4, xleaf -1,
# xscale 4). Arms, each one change from live (build bx10, defaults = live):
#   scale8  xscale=8  (leaf value: 8 VP per logistic unit, not 4; the 7p Armada probe +20.5 v +9.1)
#   puct05  xpuct=0.5 (less weight on Scholar-X's priors at my nodes)
#   cands6  xcands=6  (Scholar-X's top 6 card uses join Mason's candidates, not 4)
# SCREEN: held-out gen030 field, seed 907, 100 paired deals at 3/5/7 per arm. Pick the arm with the
# largest pooled (up - down) over base; ties to the cheaper. No claim from the screen.
# CONFIRM (confirm-screen.sh, written after the pick, before its games): the picked arm on fresh
# seed 909, 400 paired deals at 3/5/7, primary = pooled win, exact two-sided sign test, p < 0.05;
# then the Scholar-field no-degradation check on the gate deals (seed 777).
set -u
cd ~/bg-sw7/xl
echo 1000 > /proc/self/oom_score_adj
B=~/bg-sw7/bx10/build/sw7; N=~/bg-sw7/xl/gen060.policy.bin; F=~/bg-sw7/xl/heldout-gen030.policy.bin; TH=15
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
mkdir -p scr
for n in 3 5 7; do for name in base scale8 puct05 cands6; do
  case $name in base) extra="";; scale8) extra="xscale=8";; puct05) extra="xpuct=0.5";; cands6) extra="xcands=6";; esac
  nice -n 15 $B xoracle bench n=$n flags=7 edifice=0 pairs=100 seed=907 threads=$TH me=oracle field=scholar \
    net=$N fieldnet=$F $extra out=scr/$name-gen030-all-${n}p.jsonl | grep -v '^row' > scr/$name-gen030-all-${n}p.txt
  log "screen $name ${n}p at 100"
done; done
log "screen finished"
