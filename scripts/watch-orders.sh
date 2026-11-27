#!/usr/bin/env bash
# Block until team.json has an order with status "new", then print those orders (one JSON per line).
# Run it in the background; when it exits, handle the orders and start it again.
#   bash watch-orders.sh <project>/.claude/office/team.json [intervalSeconds]
F="${1:?path to team.json}"; I="${2:-5}"
has_new() { python3 -c "import json,sys;o=json.load(open(sys.argv[1])).get('orders',[]);sys.exit(0 if any(x.get('status')=='new' for x in o) else 1)" "$F" 2>/dev/null; }
until [ -f "$F" ] && has_new; do sleep "$I"; done
python3 -c "import json,sys;[print(json.dumps(x,ensure_ascii=False)) for x in json.load(open(sys.argv[1]))['orders'] if x.get('status')=='new']" "$F"
