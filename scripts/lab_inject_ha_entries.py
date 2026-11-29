#!/usr/bin/env python3
"""本机联调：向 HA .storage 注入 MQTT + lobn_office(esp) 配置项（HA 须已停止）。"""

from __future__ import annotations

import json
import secrets
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENTRIES = ROOT / "config/.storage/core.config_entries"

ESP_URL = "http://192.168.1.250:8080"
ESP_TOKEN = "change-me-esp-token"
MQTT_BROKER = "127.0.0.1"


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def eid() -> str:
    # ULID-ish for HA entry_id
    return "01LAB" + secrets.token_hex(10).upper()


def main() -> int:
    if not ENTRIES.exists():
        print("missing", ENTRIES, file=sys.stderr)
        return 1
    data = json.loads(ENTRIES.read_text(encoding="utf-8"))
    entries: list[dict] = data.setdefault("data", {}).setdefault("entries", [])
    domains = {e.get("domain") for e in entries}

    if "mqtt" not in domains:
        entries.append(
            {
                "created_at": now(),
                "data": {
                    "broker": MQTT_BROKER,
                    "port": 1883,
                    "username": "",
                    "password": "",
                },
                "disabled_by": None,
                "discovery_keys": {},
                "domain": "mqtt",
                "entry_id": eid(),
                "minor_version": 2,
                "modified_at": now(),
                "options": {},
                "pref_disable_new_entities": False,
                "pref_disable_polling": False,
                "source": "user",
                "subentries": [],
                "title": "MQTT",
                "unique_id": None,
                "version": 1,
            }
        )
        print("injected mqtt ->", MQTT_BROKER)
    else:
        print("mqtt already present")

    if "lobn_office" not in domains:
        entries.append(
            {
                "created_at": now(),
                "data": {
                    "store_id": 1,
                    "room_id": 1,
                    "door_adapter": "esp",
                    "gate_node": "front_gate",
                    "inner_node": "classroom_1",
                    "gate_state_entity": "",
                    "inner_state_entity": "",
                    "open_url": "",
                    "close_url": "",
                    "esp_base_url": ESP_URL,
                    "esp_token": ESP_TOKEN,
                    "open_seconds": 5,
                    "door_method": "POST",
                    "door_timeout": 3,
                    "cloud_base_url": "",
                    "cloud_hmac_secret": "",
                    "cctv_event_hmac_secret": "",
                    "cctv_enroll_url": "",
                    "cctv_enroll_hmac_secret": "",
                    "wecom_webhook": "",
                    "night_face_mode": "stricter",
                    "grant_prefetch_minutes": 15,
                    "face_cooldown_sec": 120,
                    "grant_cooldown_sec": 30,
                },
                "disabled_by": None,
                "discovery_keys": {},
                "domain": "lobn_office",
                "entry_id": eid(),
                "minor_version": 1,
                "modified_at": now(),
                "options": {},
                "pref_disable_new_entities": False,
                "pref_disable_polling": False,
                "source": "user",
                "subentries": [],
                "title": "智慧办公室 · 店 1",
                "unique_id": "lobn_office_1",
                "version": 1,
            }
        )
        print("injected lobn_office esp ->", ESP_URL)
    else:
        # update esp settings if present
        for e in entries:
            if e.get("domain") == "lobn_office":
                e.setdefault("data", {})
                e["data"]["door_adapter"] = "esp"
                e["data"]["esp_base_url"] = ESP_URL
                e["data"]["esp_token"] = ESP_TOKEN
                e["modified_at"] = now()
                print("updated lobn_office esp settings")
                break

    ENTRIES.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote", ENTRIES)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
