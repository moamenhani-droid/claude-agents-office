#!/usr/bin/env bash
# Prepare a project for the Agents Office.
#   bash setup.sh [projectDir] [port]
set -euo pipefail
SKILL="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="$(cd "${1:-$PWD}" && pwd)"
PORT="${2:-8099}"
DATA="$PROJECT/.claude/office"
mkdir -p "$DATA"
if [ ! -f "$DATA/office.config.json" ]; then
  cp "$SKILL/templates/office.config.example.json" "$DATA/office.config.json"
  echo "created $DATA/office.config.json (edit the members and rules)"
else
  echo "kept existing $DATA/office.config.json"
fi
# launch.json entry for the desktop app's preview_start
python3 - "$PROJECT/.claude/launch.json" "$SKILL/office/server.js" "$PROJECT" "$PORT" <<'PY'
import json, os, sys
path, server, project, port = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
data = {"version": "0.0.1", "configurations": []}
if os.path.exists(path):
    with open(path) as f:
        data = json.load(f)
cfgs = [c for c in data.setdefault("configurations", []) if c.get("name") != "Agents Office"]
cfgs.append({"name": "Agents Office", "runtimeExecutable": "node", "runtimeArgs": [server, project, str(port)], "port": port})
data["configurations"] = cfgs
with open(path, "w") as f:
    json.dump(data, f, indent=2)
print("launch entry 'Agents Office' on port", port, "in", path)
PY
# runtime files stay out of git
IGN="$PROJECT/.gitignore"
for f in team.json chat.jsonl meeting.jsonl meeting-actions.json meeting-minutes.md "PLAN-*.md"; do
  line=".claude/office/$f"
  grep -qxF "$line" "$IGN" 2>/dev/null || echo "$line" >> "$IGN"
done
echo "start it:  node \"$SKILL/office/server.js\" \"$PROJECT\" $PORT   then open http://localhost:$PORT"
