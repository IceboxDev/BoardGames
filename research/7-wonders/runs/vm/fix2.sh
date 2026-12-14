#!/bin/bash
# Fix 2 — plan oracle on Strategist's lost G-H2 deals (6p 91, 7p 147).
# Each plan arm (my seat follows that plan in every rollout and candidate list)
# is set against an equal number of A/A arms (plain Strategist, other search
# luck: sseed=1..6), so "rescues" are counted against what a re-roll rescues.
echo 1000 > /proc/self/oom_score_adj
cd ~/bg-sw7
B=b35/build/sw7
C="set=G-H2 opp=arch iters=3000 worlds=1000 hybrid=1 endgame=3 net=val/net4.bin threads=14 games=999 diag=0"
mkdir -p arena/plan
run() {  # name n args...
  local name=$1 n=$2; shift 2
  local f=arena/plan/$name-n$n.jsonl
  [ -s "$f" ] && grep -q '"type":"game"' "$f" && [ "$(grep -c '"type":"game"' "$f")" -ge "$(tr ',' '\n' < arena/sci/lost-n$n.txt | wc -l)" ] && return
  nice -n 15 $B arena n=$n $C only=$(cat arena/sci/lost-n$n.txt) out=$f "$@" | tail -1
}
for n in 6 7; do
  run self-arch $n self=arch          # identity check: must lose every deal again
done
for k in 1 2 3 4 5 6; do
  p=$(echo sci sci3 mil civ wonder deny | cut -d' ' -f$k)
  for n in 6 7; do
    run self-$p $n self=$p
    run aa-s$k $n sseed=$k
  done
done
date -u +"%F %T done"
