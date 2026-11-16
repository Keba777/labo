#!/usr/bin/env bash
# End-to-end API smoke test against a running, seeded API.
#   BASE=http://localhost:8090 ./scripts/smoke.sh
set -euo pipefail
BASE=${BASE:-http://localhost:4200}
JAR=$(mktemp)
trap 'rm -f "$JAR"' EXIT
H=(-H 'X-Requested-With: labo' -H 'Content-Type: application/json')
pass=0; fail=0
check() { # name expected actual
  if [[ "$2" == "$3" ]]; then echo "  ✓ $1"; pass=$((pass+1)); else echo "  ✗ $1 (expected $2, got $3)"; fail=$((fail+1)); fi
}
login() { rm -f "$JAR"; curl -s -c "$JAR" "${H[@]}" -X POST "$BASE/api/v1/auth/login" -d "{\"email\":\"$1@labo.dev\",\"password\":\"labo1234\"}" >/dev/null; }
get() { curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/$1"; }
post() { curl -s -w '\n%{http_code}' -b "$JAR" -c "$JAR" "${H[@]}" -H "X-Lab-Id: $LAB" -X POST "$BASE/api/v1/$1" -d "$2"; }
json() { python3 -c "import sys,json; d=json.load(sys.stdin); print($1)"; }

echo "auth"
check "health" 200 "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/health")"
check "login rejects bad password" 401 "$(curl -s -o /dev/null -w '%{http_code}' "${H[@]}" -X POST "$BASE/api/v1/auth/login" -d '{"email":"yonas@labo.dev","password":"nope"}')"
check "POST without CSRF header" 403 "$(curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -X POST "$BASE/api/v1/auth/login" -d '{}')"
login yonas
LAB=$(curl -s -b "$JAR" "$BASE/api/v1/auth/me" | json "[l for l in d['labs'] if l['code']=='MBL'][0]['id']")
check "me resolves MBL lab" 24 "${#LAB}"
check "refresh rotates" 200 "$(curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -c "$JAR" "${H[@]}" -X POST "$BASE/api/v1/auth/refresh")"

echo "read endpoints (manager)"
for p in dashboard labs/board equipment inventory 'inventory/expiring' samples projects maintenance incidents certifications/matrix reports/overview audit 'search?q=nano' notifications users locations 'bookings?mine=1'; do
  check "GET $p" 200 "$(get "$p")"
done
check "audit chain verifies" True "$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/audit/verify" | json "d['ok']")"
check "csv export" 200 "$(get reports/export/bookings.csv)"

echo "booking engine"
EQ=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/equipment?q=NanoDrop" | json "d['items'][0]['_id']")
START=$(python3 -c "import datetime as d;t=d.datetime.now(d.timezone.utc).replace(tzinfo=None)+d.timedelta(days=20);print(t.replace(hour=4,minute=0,second=0,microsecond=0).isoformat()+'Z')")
END=$(python3 -c "import datetime as d;t=d.datetime.now(d.timezone.utc).replace(tzinfo=None)+d.timedelta(days=20);print(t.replace(hour=4,minute=45,second=0,microsecond=0).isoformat()+'Z')")
R=$(post bookings "{\"equipment\":\"$EQ\",\"start\":\"$START\",\"end\":\"$END\",\"purpose\":\"smoke\"}")
check "create booking" 201 "$(tail -1 <<<"$R")"
BID=$(head -1 <<<"$R" | json "d['items'][0]['_id']")
check "overlapping booking → 409" 409 "$(post bookings "{\"equipment\":\"$EQ\",\"start\":\"$START\",\"end\":\"$END\"}" | tail -1)"
check "cancel booking" 200 "$(post "bookings/$BID/cancel" '{"note":"smoke"}' | tail -1)"
check "cancel twice → 409" 409 "$(post "bookings/$BID/cancel" '{}' | tail -1)"

echo "concurrency: 12 parallel requests for one slot"
S2=$(python3 -c "import datetime as d;t=d.datetime.now(d.timezone.utc).replace(tzinfo=None)+d.timedelta(days=19);print(t.replace(hour=5,minute=0,second=0,microsecond=0).isoformat()+'Z')")
E2=$(python3 -c "import datetime as d;t=d.datetime.now(d.timezone.utc).replace(tzinfo=None)+d.timedelta(days=19);print(t.replace(hour=5,minute=30,second=0,microsecond=0).isoformat()+'Z')")
codes=$(for i in $(seq 1 12); do (curl -s -o /dev/null -w '%{http_code}\n' -b "$JAR" "${H[@]}" -H "X-Lab-Id: $LAB" -X POST "$BASE/api/v1/bookings" -d "{\"equipment\":\"$EQ\",\"start\":\"$S2\",\"end\":\"$E2\"}" &) ; done; wait; sleep 2)
sleep 2
created=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/bookings?equipment=$EQ&from=$S2&to=$E2&status=approved,pending" | json "len(d['items'])")
check "exactly one booking won the race" 1 "$created"

echo "training gate (student)"
login liya
TI2=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/equipment?q=Ti2" | json "d['items'][0]['_id']")
check "uncertified student blocked (403 NOT_CERTIFIED)" NOT_CERTIFIED "$(post bookings "{\"equipment\":\"$TI2\",\"start\":\"$START\",\"end\":\"$END\"}" | head -1 | json "d['error']['code']")"
check "student cannot read audit" 403 "$(get audit)"
check "student cannot approve" 403 "$(post "bookings/$BID/approve" '{}' | tail -1)"

echo "inventory ledger"
login meron
ITEM=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/inventory?q=Agarose" | json "d['items'][0]['_id']")
LOT=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/inventory/$ITEM" | json "[l for l in d['lots'] if l['status']=='active'][0]['_id']")
check "consume 1 g" 201 "$(post inventory/movements "{\"lot\":\"$LOT\",\"type\":\"consume\",\"quantity\":1}" | tail -1)"
check "over-consume → 409" INSUFFICIENT_STOCK "$(post inventory/movements "{\"lot\":\"$LOT\",\"type\":\"consume\",\"quantity\":999999}" | head -1 | json "d['error']['code']")"

echo "samples"
BOX=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/locations" | json "[l for l in d['items'] if l['type']=='box'][0]['_id']")
check "register sample into first free cell" 201 "$(post samples "{\"type\":\"Genomic DNA\",\"name\":\"smoke\",\"box\":\"$BOX\",\"volume\":50}" | tail -1)"
OCC=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/locations/$BOX/grid" | json "d['samples'][0]['_id']")
TAKEN=$(curl -s -b "$JAR" -H "X-Lab-Id: $LAB" "$BASE/api/v1/locations/$BOX/grid" | json "str(d['samples'][1]['row'])+','+str(d['samples'][1]['col'])")
check "move into occupied cell → CELL_OCCUPIED" CELL_OCCUPIED "$(post "samples/$OCC/move" "{\"box\":\"$BOX\",\"row\":${TAKEN%,*},\"col\":${TAKEN#*,}}" | head -1 | json "d['error']['code']")"

echo
echo "$pass passed, $fail failed"
[[ $fail -eq 0 ]]
