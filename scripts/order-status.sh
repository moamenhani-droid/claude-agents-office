#!/usr/bin/env bash
# Update an order the owner sees in the office.
#   bash order-status.sh <orderId> <new|accepted|working|done|declined> "<one-sentence note>" [port]
set -euo pipefail
ID="${1:?order id}"; ST="${2:?status}"; NOTE="${3:-}"; PORT="${4:-8099}"
BODY=$(python3 -c "import json,sys;print(json.dumps({'id':sys.argv[1],'status':sys.argv[2],'note':sys.argv[3]},ensure_ascii=False))" "$ID" "$ST" "$NOTE")
curl -sS -X POST "http://127.0.0.1:$PORT/team/order-status" -H 'Content-Type: application/json' --data-binary "$BODY"; echo
