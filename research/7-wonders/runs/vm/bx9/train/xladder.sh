#!/bin/bash
# The expansion ladder gate's cells: `sw7 xoracle bench` substitution runs (me in a field),
# 5 setups x 3, 5, 7 seats, rows into OUTDIR/<me>-in-<field>-<setup>-<n>p.jsonl. A rerun
# resumes (deals already written are skipped). Table: train/xladder.py OUTDIR <me>-in-<field>.
#   train/xladder.sh build/sw7 NET OUTDIR ME FIELD PAIRS SEED THREADS [extra bench args...]
#   e.g. train/xladder.sh build/sw7 gen060.policy.bin gate oracle scholar 600 777 15 xopp=1 xme=1
set -euo pipefail
sw7=$1; net=$2; out=$3; me=$4; field=$5; pairs=$6; seed=$7; threads=$8; shift 8
extra=("$@")
mkdir -p "$out"
for cell in "leaders 1 0" "cities 2 0" "armada 4 0" "all 7 0" "all+edifice 7 1"; do
  read -r name flags ed <<< "$cell"
  for n in 3 5 7; do
    f="$out/$me-in-$field-$name-${n}p"
    if [ -s "$f.jsonl" ] && [ "$(grep -c '"d":' "$f.jsonl")" -ge "$pairs" ]; then continue; fi
    echo "$(TZ=Europe/Berlin date '+%F %T %Z') start $name ${n}p" >> "$out/progress.log"
    "$sw7" xoracle bench n=$n flags=$flags edifice=$ed pairs=$pairs seed=$seed threads=$threads me=$me field=$field \
      net="$net" out="$f.jsonl" "${extra[@]}" | grep -v '^row' >> "$f.txt"
    echo "$(TZ=Europe/Berlin date '+%F %T %Z') done  $name ${n}p" >> "$out/progress.log"
  done
done
