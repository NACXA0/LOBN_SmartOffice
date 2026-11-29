#!/usr/bin/env bash
# 本机商业闭环快检：ESP ↔ HA sense/door ↔ MQTT grant ↔ SmartOffice ↔ 摄像头
set -u
ROOT="$(cd "$(dirname "$BASH_SOURCE[0]")/.." && pwd)"
ESP_IP="${ESP_IP:-192.168.1.250}"
ESP_TOKEN="${ESP_TOKEN:-change-me-esp-token}"
HA="${HA_URL:-http://127.0.0.1:8123}"
SO="${SMARTOFFICE_URL:-http://127.0.0.1:8080}"
MQTT_HOST="${MQTT_HOST:-127.0.0.1}"
pass=0; fail=0
ok(){ echo "PASS  $1"; pass=$((pass+1)); }
bad(){ echo "FAIL  $1 — $2"; fail=$((fail+1)); }

echo "=== 1. ESP door ==="
if curl -fsS -m3 "http://$ESP_IP:8080/v1/health" -o /tmp/e2e_esp.json; then
  ok "esp.health $(cat /tmp/e2e_esp.json)"
else
  bad "esp.health" "unreachable"
fi
CID="e2e-$(date +%s)"
# Wait out a prior pulse (busy→409) so reruns after manual_open stay deterministic.
for _ in 1 2 3 4 5 6; do
  code=$(curl -sS -m3 -o /tmp/e2e_door.json -w '%{http_code}' -X POST "http://$ESP_IP:8080/v1/door/command" \
    -H "Authorization: Bearer $ESP_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"schema\":\"door.command.v1\",\"action\":\"open\",\"command_id\":\"$CID\",\"seconds\":0.5}" || true)
  [[ "$code" != "409" ]] && break
  sleep 1
  CID="e2e-$(date +%s)"
done
[[ "$code" == "200" ]] && ok "esp.door.pulse" || bad "esp.door.pulse" "HTTP $code $(cat /tmp/e2e_door.json 2>/dev/null)"

echo "=== 2. Platform ==="
for name_url in "mqtt:$MQTT_HOST:1883" "ha:$HA/api/" "smartoffice:$SO/" "ui:http://127.0.0.1:5173/"; do
  name=${name_url%%:*}; rest=${name_url#*:}
  if [[ "$name" == "mqtt" ]]; then
    host=${rest%%:*}; port=${rest##*:}
    if timeout 1 bash -c "echo >/dev/tcp/$host/$port" 2>/dev/null; then ok "mqtt"; else bad "mqtt" "down"; fi
  else
    code=$(curl -sS -m2 -o /dev/null -w '%{http_code}' "$rest" || echo 000)
    if [[ "$code" =~ ^(200|302|401)$ ]]; then ok "$name($code)"; else bad "$name" "$code"; fi
  fi
done

echo "=== 3. HA esp sense ==="
TS=$(date +%s)
sense=$(curl -sS -m3 -o /tmp/e2e_sense.json -w '%{http_code}' -X POST "$HA/api/lobn_office/esp/sense" \
  -H "Authorization: Bearer $ESP_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"schema\":\"esp.sense.v1\",\"event_id\":\"lab-$TS\",\"kind\":\"telemetry\",\"ts\":$TS,\"temperature_c\":22.5,\"humidity_pct\":40,\"device\":{\"dht\":true,\"pir\":false,\"button\":false}}" || true)
if [[ "$sense" == "200" ]]; then ok "ha.sense $(cat /tmp/e2e_sense.json)"; else bad "ha.sense" "HTTP $sense $(cat /tmp/e2e_sense.json 2>/dev/null)"; fi

echo "=== 4. MQTT grant → door topic (bus smoke) ==="
GRANT_CID="grant-$TS"
python3 - <<PY > /tmp/e2e_mqtt_cmd.txt 2>/tmp/e2e_mqtt_err.txt
import json, time, threading, sys
try:
    from paho.mqtt import client as mqtt
except ImportError:
    sys.exit(2)
got=[]; done=threading.Event()
def on_message(c,u,msg):
    got.append(msg.payload.decode()); done.set()
sub=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="e2e-sub")
sub.on_message=on_message
sub.connect("$MQTT_HOST", 1883, 60)
sub.subscribe("home/+/door/command", qos=1)
sub.loop_start(); time.sleep(0.3)
payload={"schema":"business.access.grant.v1","node":"front_gate","door":"front_gate","ttl_sec":3,"reason":"face_match","subject":{"user_id":"lab"},"command_id":"$GRANT_CID","expires_at":"2099-01-01T00:00:00+00:00","ts":$TS}
pub=mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id="e2e-pub")
pub.connect("$MQTT_HOST", 1883, 60)
pub.publish("business/access/grant", json.dumps(payload), qos=1); pub.disconnect()
ok=done.wait(5); sub.loop_stop(); sub.disconnect()
print(got[0] if got else "")
sys.exit(0 if ok else 1)
PY
mqtt_rc=$?
if [[ "$mqtt_rc" -eq 0 ]] && grep -qE "OPEN|$GRANT_CID" /tmp/e2e_mqtt_cmd.txt 2>/dev/null; then
  ok "mqtt.grant_to_command $(cat /tmp/e2e_mqtt_cmd.txt)"
elif [[ "$mqtt_rc" -eq 2 ]]; then
  bad "mqtt.tools" "need paho-mqtt (project .venv) or mosquitto-clients"
else
  bad "mqtt.grant_to_command" "no HA automation echo. got=$(cat /tmp/e2e_mqtt_cmd.txt 2>/dev/null) err=$(cat /tmp/e2e_mqtt_err.txt 2>/dev/null)"
fi

echo "=== 5. HA EspDoorAdapter manual_open ==="
HA_TOKEN="${HA_TOKEN:-}"
[[ -z "$HA_TOKEN" && -f "$ROOT/.local/ha_token.txt" ]] && HA_TOKEN=$(cat "$ROOT/.local/ha_token.txt")
if [[ -n "$HA_TOKEN" ]]; then
  code=$(curl -sS -m8 -o /tmp/e2e_manual.json -w '%{http_code}' -X POST "$HA/api/services/lobn_office/manual_open" \
    -H "Authorization: Bearer $HA_TOKEN" -H 'Content-Type: application/json' \
    -d '{"actor":"e2e-lab"}' || true)
  sleep 0.4
  door=$(curl -sS -m3 "http://$ESP_IP:8080/v1/health" | python3 -c 'import sys,json;d=json.load(sys.stdin);print(d.get("door"),d.get("command_id",""))' 2>/dev/null || echo "?")
  if [[ "$code" == "200" ]]; then ok "ha.manual_open -> esp($door)"; else bad "ha.manual_open" "HTTP $code"; fi
else
  bad "ha.manual_open" "missing HA_TOKEN / .local/ha_token.txt"
fi

echo "=== 6. Camera / Frigate ==="
if timeout 3 bash -c 'echo >/dev/tcp/192.168.15.1/554' 2>/dev/null; then ok "camera.rtsp"; else bad "camera.rtsp" "554 closed"; fi
fcode=$(curl -sS -m2 -o /dev/null -w '%{http_code}' http://127.0.0.1:5000/api/version 2>/dev/null || true)
[[ -z "$fcode" || "$fcode" == "000" ]] && fcode=000
[[ "$fcode" == "200" ]] && ok "frigate($fcode)" || bad "frigate" "HTTP $fcode (pull/start .local compose)"

echo "=== summary pass=$pass fail=$fail ==="
[[ "$fail" -eq 0 ]]
