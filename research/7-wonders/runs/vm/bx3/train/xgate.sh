#!/bin/bash
# The Scholar-X gate: an SWP3 net against Mason (the C++ tuned Architect with its expansion
# evaluation — move for move the TS Mason, tests/xarchitect_parity_test.cpp; and the C++ policy is
# move for move the TS Scholar-X, tests/xpolicy_test.cpp), paired (`sw7 xeval`: each deal twice,
# seats swapped). 15 cells: Leaders, Cities, Armada, all three, all three + Edifice at 3, 5, 7 seats.
# A cell passes when the 95 % interval of Scholar-X's win share is above 50 %.
#   train/xgate.sh build/sw7 gen030.policy.bin OUTDIR [pairs=1000] [seed=20001] [threads=8]
set -euo pipefail
sw7=$1; net=$2; out=$3; pairs=${4:-1000}; seed=${5:-20001}; threads=${6:-8}
mkdir -p "$out"
printf "%-12s %2s  %-26s %-22s %s\n" setup n "win (95% CI)" "margin (95% CI)" verdict | tee "$out/gate.txt"
for cell in "leaders 1 0" "cities 2 0" "armada 4 0" "all 7 0" "all+edifice 7 1"; do
  set -- $cell
  name=$1; sets=$2; ed=$3
  for n in 3 5 7; do
    f="$out/$name-${n}p.txt"
    [ -s "$f" ] || "$sw7" xeval a="$net" b=mason games="$pairs" sizes=$n sets=$sets edifice=$ed seed=$seed \
      threads=$threads out="$out/$name-${n}p.jsonl" > "$f"
    line=$(grep '^all ' "$f")
    w=$(echo "$line" | awk '{print $5}' | tr -d '%'); hw=$(echo "$line" | awk '{print $7}')
    m=$(echo "$line" | awk '{print $9}'); hm=$(echo "$line" | awk '{print $11}')
    v=$(awk -v w="$w" -v h="$hw" 'BEGIN{print (w-h>50)?"PASS":"fail"}')
    printf "%-12s %2s  %5.1f%% [%5.1f, %5.1f]      %+6.2f [%+6.2f, %+6.2f]  %s\n" $name $n $w \
      $(awk -v w="$w" -v h="$hw" 'BEGIN{print w-h, w+h}') $m $(awk -v m="$m" -v h="$hm" 'BEGIN{print m-h, m+h}') $v \
      | tee -a "$out/gate.txt"
  done
done
