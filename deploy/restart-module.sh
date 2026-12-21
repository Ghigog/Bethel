#!/usr/bin/env bash
# Runs on the server: asks Bethel to write one module again from the start (src/lib/server/restart.ts). The old
# module is kept beside it. Reads {"course": "...", "module": 1} on standard input. The repository is public, so this
# never prints the course, a lesson or the password.
set -euo pipefail
BODY=$(cat)
ENVF=/opt/bethel/shared/.env
envval() { sudo grep -E "^$1=" "$ENVF" 2>/dev/null | tail -n1 | cut -d= -f2- | sed -E 's/^["'\'']|["'\'']$//g' || true; }
sysval() { sudo systemctl show bethel -p Environment --value 2>/dev/null | tr ' ' '\n' | grep -E "^$1=" | tail -n1 | cut -d= -f2- || true; }
PORT=$(envval PORT); PORT=${PORT:-$(sysval PORT)}; PORT=${PORT:-3002}

H=(-sS -H 'Content-Type: application/json')
PW=$(envval APP_PASSWORD); PW=${PW:-$(sysval APP_PASSWORD)}
if [ -n "$PW" ]; then
  TOKEN=$(PW="$PW" node -e 'process.stdout.write(JSON.stringify({password:process.env.PW}))' \
    | curl -sS -D - -o /dev/null -H 'Content-Type: application/json' --data-binary @- "http://127.0.0.1:$PORT/api/login" \
    | tr -d '\r' | grep -i '^set-cookie: gu_session=' | sed -E 's/^[^=]*=([^;]*).*/\1/' || true)
  unset PW
  [ -n "$TOKEN" ] || { echo "::error::Couldn't sign in on the server."; exit 1; }
  H+=(-H "Cookie: gu_session=$TOKEN")
fi
call() { printf '%s' "$BODY" | curl "${H[@]}" -X "$1" --data-binary @- "http://127.0.0.1:$PORT/api/admin/restart-module"; }
field() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const v=JSON.parse(s)[process.argv[1]];process.stdout.write(v==null?"":String(v))})' "$1"; }

R=$(call POST)
E=$(printf '%s' "$R" | field error)
[ -z "$E" ] || { echo "::error::Nothing was changed: $E"; exit 1; }
echo "Started. $(printf '%s' "$R" | field kept) old lesson(s) kept aside."

# the writing runs inside Bethel, so it carries on even if this stops
for i in $(seq 1 60); do
  sleep 60
  S=$(call PUT); st=$(printf '%s' "$S" | field status)
  echo "$(date -u +%H:%M) $st: step $(printf '%s' "$S" | field step) of $(printf '%s' "$S" | field steps)"
  case "$st" in running) ;; done) echo "The first lesson is ready."; exit 0;; *) echo "::error::The writing stopped. Unlock the module in Bethel to go on from where it was."; exit 1;; esac
done
echo "Still writing after an hour; it carries on inside Bethel."
