#!/bin/sh
# Waits until an editor's note on an edition of the report is waiting for its
# answer, prints what is waiting, and stops. Run in the background from the
# Claude Code session that wrote the edition: when it stops, the session wakes,
# answers (src/worker/note-reply.ts), and starts it again.
#   scripts/watch-notes.sh <slug> [site]      site: https://sillygoose.tv unless given
# Gives up quietly after six hours with nothing to answer.
SLUG="$1"
SITE="${2:-https://sillygoose.tv}"
[ -n "$SLUG" ] || { echo "Say which edition: its slug, like 2026-11-22."; exit 1; }
n=0
while [ "$n" -lt 5400 ]; do
  found=$(curl -sf --max-time 10 "$SITE/report/$SLUG/notes.json" | python3 -c '
import json, sys
try:
    notes = json.load(sys.stdin)["notes"]
except Exception:
    sys.exit(0)
waiting = [n for n in notes if n.get("waiting")]
if waiting:
    print(json.dumps({"waiting": waiting}, ensure_ascii=False, indent=1))
')
  if [ -n "$found" ]; then
    echo "$found"
    exit 0
  fi
  n=$((n + 1))
  sleep 4
done
echo "Nothing to answer in six hours. The watch has stopped."
