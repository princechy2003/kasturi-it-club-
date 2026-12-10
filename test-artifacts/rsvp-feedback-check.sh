#!/usr/bin/env bash
# Checks that event RSVP and feedback are saved and read back.
set -u
API=http://127.0.0.1:4000/api
MY=/c/xampp/mysql/bin/mysql.exe
DB=kasturi_smoke
M=/tmp/rsvp_m.txt; A=/tmp/rsvp_a.txt
rm -f "$M" "$A"

curl -s -c "$M" -o /dev/null -H "Content-Type: application/json" \
  -d '{"username":"testmember","password":"TestPass123!"}' $API/auth/login
curl -s -c "$A" -o /dev/null -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"ChangeMe123!"}' $API/auth/login

MID=$($MY -u root $DB -N -e "SELECT id FROM users WHERE username='testmember'")

$MY -u root $DB -e "
  INSERT INTO events (title, description, starts_at, ends_at, status, event_type)
  VALUES ('RSVP SAVE CHECK', 'temp', DATE_SUB(NOW(), INTERVAL 2 DAY), DATE_SUB(NOW(), INTERVAL 2 DAY), 'published', 'physical');"
EID=$($MY -u root $DB -N -e "SELECT id FROM events WHERE title='RSVP SAVE CHECK'")
echo "event $EID, member $MID"

echo "1) RSVP going"
curl -s -b "$M" -o /dev/null -w "   http %{http_code}\n" -H "Content-Type: application/json" \
  -d '{"action":"going"}' $API/events/$EID/rsvp

echo "2) leave feedback 4/5"
curl -s -b "$M" -o /dev/null -w "   http %{http_code}\n" -H "Content-Type: application/json" \
  -d '{"rating":4,"comment":"Good session, wants a longer demo."}' $API/events/$EID/feedback

echo "3) read it back from /events"
curl -s -b "$M" $API/events | python -c "
import sys,json
ev=[e for e in json.load(sys.stdin)['events'] if e['id']==$EID][0]
print('   my_status   :', ev['my_status'])
print('   ended       :', ev['event_ended'])
print('   my_feedback :', ev['my_feedback'])
"

echo "4) edit to 5/5 with new words"
curl -s -b "$M" -o /dev/null -w "   http %{http_code}\n" -H "Content-Type: application/json" \
  -d '{"rating":5,"comment":"Best one yet."}' $API/events/$EID/feedback
curl -s -b "$M" $API/events | python -c "
import sys,json
ev=[e for e in json.load(sys.stdin)['events'] if e['id']==$EID][0]
print('   my_feedback :', ev['my_feedback'])
"
echo "   rows in database:"
$MY -u root $DB -N -e "SELECT CONCAT('     ', user_id, ' ', rating, ' ', comment) FROM event_feedback WHERE event_id=$EID"

echo "5) staff report shows the words"
curl -s -b "$A" $API/admin/events/$EID/report | python -c "
import sys,json
f=json.load(sys.stdin)['feedback']
print('   count:', f['count'], 'avg:', f['average_rating'])
for r in f['responses']: print('   ', r['full_name'], r['rating'], '/5 -', r['comment'])
"

echo "6) cleanup"
$MY -u root $DB -e "DELETE FROM event_feedback WHERE event_id=$EID; DELETE FROM event_rsvps WHERE event_id=$EID; DELETE FROM events WHERE id=$EID;"
$MY -u root $DB -N -e "SELECT CONCAT('   leftover events: ', COUNT(*)) FROM events WHERE id=$EID"
