#!/bin/bash
# VM-side chain: after scale8's held-out stage, decide by its pre-registered primary (pooled margin
# t test p < 0.05, positive). Fail -> stop its Scholar check, start end2. Pass -> let the Scholar
# check finish, then start end2.
cd ~/bg-sw7/xl
log() { echo "$(TZ=Europe/Berlin date '+%F %T %Z') $*" >> opp/progress.log; }
until grep -q "confirm8 heldout finished" opp/progress.log; do sleep 120; done
line=$(python3 robust/cmp.py conf8 | grep POOLED)
log "chain8: scale8 held-out $line"
pass=$(echo "$line" | python3 -c "
import re,sys; s=sys.stdin.read(); m=re.search(r'dmargin ([+-][0-9.]+) .* p ([0-9.]+)\s*$', s.strip())
print(1 if m and float(m.group(1))>0 and float(m.group(2))<0.05 else 0)")
if [ "$pass" = 1 ]; then
  log "chain8: scale8 PASSED primary; waiting for its Scholar check"
  until grep -q "confirm8 scholar finished" opp/progress.log; do sleep 120; done
else
  log "chain8: scale8 FAILED primary; stopping its Scholar check"
  for p in $(pgrep -f "[c]onfirm-scale8.sh"); do kill $p; done; sleep 1
  for p in $(pgrep -f "[x]scale=8"); do kill $p; done
fi
log "chain8: starting end2"
exec ./robust/end2.sh
