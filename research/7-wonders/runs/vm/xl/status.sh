#!/bin/bash
# Rewrites ~/bg-sw7/xl/gate/STATUS.md every 5 minutes until gate2 finishes.
cd ~/bg-sw7/xl/gate
while true; do
  { echo "# M7 ladder gate status — $(TZ=Europe/Berlin date '+%F %T %Z')"; echo; echo '```'; tail -5 progress.log; echo '```'; echo
    python3 ~/bg-sw7/bx6/train/xladder.py . oracle-in-scholar scholar-in-mason oldoracle-in-scholar; } > STATUS.md.tmp && mv STATUS.md.tmp STATUS.md
  grep -q "gate2 finished" progress.log && break
  sleep 300
done
