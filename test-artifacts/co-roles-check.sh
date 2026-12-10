#!/usr/bin/env bash
# Checks that the four co- roles exist, carry their seat's tools, and are not seats.
set -u
API=http://127.0.0.1:4000/api
MY=/c/xampp/mysql/bin/mysql.exe; DB=kasturi_smoke
A=/tmp/co_a.txt; M=/tmp/co_m.txt
rm -f "$A" "$M"

curl -s -c "$A" -o /dev/null -H "Content-Type: application/json" -d '{"username":"admin","password":"ChangeMe123!"}' $API/auth/login
MID=$($MY -u root $DB -N -e "SELECT id FROM users WHERE username='testmember'")

get() { curl -s -b "$M" -o /dev/null -w "%{http_code}" "$API$1"; }

check() { # path want label
  local got; got=$(get "$1")
  if [ "$got" = "$2" ]; then echo "   ok   $3 ($got)"; else echo "   FAIL $3 (got $got, want $2)"; fi
}

for ROLE in co_secretary co_treasurer co_public_relations_head co_vice_president; do
  echo "=== $ROLE ==="
  curl -s -b "$A" -o /dev/null -w "   give role: %{http_code}\n" -X PUT -H "Content-Type: application/json" \
    -d "{\"roles\":[\"member\",\"$ROLE\"]}" $API/admin/members/$MID/roles
  rm -f "$M"
  curl -s -c "$M" -o /dev/null -H "Content-Type: application/json" -d '{"username":"testmember","password":"TestPass123!"}' $API/auth/login
  curl -s -b "$M" $API/auth/me | python -c "import sys,json;print('   roles:', json.load(sys.stdin)['member']['roles'])"

  case $ROLE in
    co_secretary)
      check /admin/members 200 "members page"
      check /admin/membership 200 "membership"
      check /letters 200 "letters"
      check /officer/minutes 200 "meeting minutes"
      check /admin/events 403 "events (should be closed)"
      ;;
    co_treasurer)
      check /admin/fees/types 200 "fee types"
      check /officer/treasury/summary 200 "treasury"
      check /admin/membership 200 "membership"
      check /admin/announcements 403 "announcements (should be closed)"
      ;;
    co_public_relations_head)
      check /admin/announcements 200 "announcements"
      check /admin/events 200 "events"
      check /officer/treasury/summary 403 "treasury (should be closed)"
      ;;
    co_vice_president)
      check /admin/subgroups 200 "subgroups"
      check /admin/dashboard 200 "admin dashboard"
      check /officer/treasury/summary 200 "treasury view"
      check /admin/announcements 403 "announcements (should be closed)"
      ;;
  esac
  curl -s -b "$A" -o /dev/null -X PUT -H "Content-Type: application/json" -d '{"roles":["member"]}' $API/admin/members/$MID/roles
done

echo "=== roles list on the members page ==="
curl -s -b "$A" $API/admin/members/roles | python -c "
import sys,json
d=json.load(sys.stdin)
names=[r['name'] for r in (d.get('roles') or [])]
print('  ', [n for n in names if n.startswith('co_')] or 'MISSING')"

echo "=== co- roles are not seats ==="
curl -s -b "$A" $API/admin/officers | python -c "
import sys,json
print('   seats:', [o['role'] for o in json.load(sys.stdin)['officers']])"

echo "=== cleanup: roles back to member only ==="
curl -s -b "$M" $API/auth/me | python -c "import sys,json;print('  ', json.load(sys.stdin)['member']['roles'])"
