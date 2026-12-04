#!/bin/bash
# 在 HAOS core-ssh 内执行：安装/更新 SmartOffice 本地附加组件并同步 packages。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
ADDONS_DIR="${ADDONS_DIR:-/addons}"
CONFIG_DIR="${CONFIG_DIR:-/config}"
SLUG_DIR="$ADDONS_DIR/smartoffice"

CLOUD_BASE_URL="${CLOUD_BASE_URL:-https://fireclassroom.nacxa.top}"
# 与 ECS 云端 hmac 对齐；可用环境变量覆盖，勿把真实生产密钥写进仓库
CLOUD_HMAC_SECRET="${CLOUD_HMAC_SECRET:-}"

echo "==> SmartOffice HAOS install"
echo "    pack=$ROOT"
echo "    addons=$ADDONS_DIR config=$CONFIG_DIR"

command -v ha >/dev/null || { echo "需要 ha CLI（core-ssh）"; exit 1; }

mkdir -p "$ADDONS_DIR" "$CONFIG_DIR/packages"
rm -rf "$SLUG_DIR"
mkdir -p "$SLUG_DIR"
cp -a "$ROOT/smartoffice/." "$SLUG_DIR/"
# 本地 add-on 仓库标记（可选）
if [[ ! -f "$ADDONS_DIR/repository.yaml" ]]; then
  cat >"$ADDONS_DIR/repository.yaml" <<'EOF'
name: LOBN local add-ons
url: local
maintainer: LOBN
EOF
fi

# packages
cp -a "$ROOT/packages/." "$CONFIG_DIR/packages/"
echo "==> packages synced:"
ls -la "$CONFIG_DIR/packages" | sed -n '1,20p'

# 确保 configuration.yaml 引用 packages（幂等追加）
CFG="$CONFIG_DIR/configuration.yaml"
if [[ -f "$CFG" ]]; then
  if ! grep -q 'face_grant_mqtt' "$CFG" 2>/dev/null; then
    echo "==> patching configuration.yaml packages include"
    if grep -q '^homeassistant:' "$CFG"; then
      # 若已有 packages: 则补三项；否则追加块
      if grep -q 'packages:' "$CFG"; then
        grep -q 'door_mqtt:' "$CFG" || sed -i '/packages:/a\    door_mqtt: !include packages/door_mqtt.yaml' "$CFG"
        grep -q 'face_grant_mqtt:' "$CFG" || sed -i '/packages:/a\    face_grant_mqtt: !include packages/face_grant_mqtt.yaml' "$CFG"
        grep -q 'rfid_asset_guard:' "$CFG" || sed -i '/packages:/a\    rfid_asset_guard: !include packages/rfid_asset_guard.yaml' "$CFG"
      else
        cat >>"$CFG" <<'EOF'

# LOBN SmartOffice packages（自动追加）
homeassistant:
  packages:
    door_mqtt: !include packages/door_mqtt.yaml
    face_grant_mqtt: !include packages/face_grant_mqtt.yaml
    rfid_asset_guard: !include packages/rfid_asset_guard.yaml
EOF
      fi
    else
      cat >>"$CFG" <<'EOF'

homeassistant:
  packages:
    door_mqtt: !include packages/door_mqtt.yaml
    face_grant_mqtt: !include packages/face_grant_mqtt.yaml
    rfid_asset_guard: !include packages/rfid_asset_guard.yaml
EOF
    fi
  else
    echo "==> configuration.yaml already references face_grant_mqtt"
  fi
else
  echo "[WARN] missing $CFG — skip package include"
fi

echo "==> ha info"
ha core info 2>/dev/null | head -20 || true
echo "==> existing addons (filter)"
ha addons 2>/dev/null | grep -Ei 'smart|frigate|mqtt|mosquitto|esphome|office' || ha addons 2>/dev/null | head -40 || true

echo "==> reload local addons"
ha addons reload || true
sleep 2

# 解析本地 slug（通常 local_smartoffice）
ADDON_SLUG=""
for cand in local_smartoffice smartoffice; do
  if ha addons info "$cand" >/dev/null 2>&1; then
    ADDON_SLUG="$cand"
    break
  fi
done
if [[ -z "$ADDON_SLUG" ]]; then
  # 再扫一次
  ADDON_SLUG=$(ha addons 2>/dev/null | awk '/smartoffice/{print $1; exit}')
fi
echo "==> addon slug=${ADDON_SLUG:-unknown}"

# 探测 Frigate 主机名
FRIGATE_HOST=""
for cand in $(ha addons 2>/dev/null | awk 'tolower($0)~ /frigate/{print $1}'); do
  FRIGATE_HOST="${cand}:5000"
  break
done
FRIGATE_URL="${FRIGATE_URL:-http://${FRIGATE_HOST:-ccab4aaf-frigate-fa:5000}}"
GO2RTC_URL="${GO2RTC_URL:-http://${FRIGATE_HOST%-*}:1984}"
# 上面 GO2RTC 粗糙；若 FRIGATE_HOST 含 :5000
if [[ "$FRIGATE_URL" == *":5000" ]]; then
  GO2RTC_URL="${FRIGATE_URL%:5000}:1984"
fi
echo "==> frigate_url=$FRIGATE_URL go2rtc_url=$GO2RTC_URL"

if [[ -z "$ADDON_SLUG" ]]; then
  echo "[INFO] 本地附加组件可能尚未被 Supervisor 发现。"
  echo "       请到 HA → 设置 → 附加组件 → 本地附加组件 安装 SmartOffice，或执行："
  echo "       ha addons reload && ha addons install local_smartoffice"
  exit 0
fi

STATE=$(ha addons info "$ADDON_SLUG" 2>/dev/null | awk -F': ' '/^state:/{print $2; exit}')
echo "==> current state=$STATE"

if [[ "$STATE" == "unknown" || -z "$STATE" ]]; then
  echo "==> install $ADDON_SLUG"
  ha addons install "$ADDON_SLUG" || true
fi

# 写 options（保留已有，覆盖关键项）
TMP_OPT=$(mktemp)
ha addons options "$ADDON_SLUG" --raw-json 2>/dev/null >"$TMP_OPT" || echo '{}' >"$TMP_OPT"
python3 - <<PY
import json, os
path="$TMP_OPT"
try:
    data=json.load(open(path))
except Exception:
    data={}
if not isinstance(data, dict):
    data={}
# Supervisor 有时包在 options 下
opts=data.get("options", data) if isinstance(data, dict) else {}
if not isinstance(opts, dict):
    opts={}
opts["cloud_base_url"]=os.environ.get("CLOUD_BASE_URL", "$CLOUD_BASE_URL")
sec=os.environ.get("CLOUD_HMAC_SECRET", "$CLOUD_HMAC_SECRET")
if sec:
    opts["cloud_hmac_secret"]=sec
opts["frigate_url"]=os.environ.get("FRIGATE_URL", "$FRIGATE_URL")
opts["go2rtc_url"]=os.environ.get("GO2RTC_URL", "$GO2RTC_URL")
opts.setdefault("door_node", "front_gate")
opts.setdefault("school_id", 1)
opts.setdefault("embedder", "mock")
opts.setdefault("detector", "hog")
json.dump(opts, open(path,"w"))
print("options keys", sorted(opts))
PY

echo "==> apply options"
ha addons options "$ADDON_SLUG" --raw-json < <(cat "$TMP_OPT") || \
  ha addons options "$ADDON_SLUG" $(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(" ".join(f"--{k}={v}" for k,v in d.items() if not isinstance(v,(list,dict))))' "$TMP_OPT") || true

echo "==> rebuild/start $ADDON_SLUG (may take several minutes)"
ha addons rebuild "$ADDON_SLUG" || ha addons build "$ADDON_SLUG" || true
ha addons start "$ADDON_SLUG" || ha addons restart "$ADDON_SLUG" || true
sleep 5
ha addons info "$ADDON_SLUG" 2>/dev/null | head -40 || true

echo "==> check config"
ha core check 2>&1 | tail -30 || true

echo "==> DONE"
echo "    Ingress: HA 侧边栏 SmartOffice"
echo "    若 packages 变更需：ha core restart（保命自动化短暂中断）"
