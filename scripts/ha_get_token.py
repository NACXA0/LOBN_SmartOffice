#!/usr/bin/env python3
"""Obtain HA access token for lab user (password grant via login flow)."""

from __future__ import annotations

import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

HA = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8123"
USER = sys.argv[2] if len(sys.argv) > 2 else "lab"
PASSWORD = sys.argv[3] if len(sys.argv) > 3 else "lab-lobn-2026"
CLIENT = f"{HA}/"


def post(url: str, payload: dict) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


def main() -> int:
    flow = post(
        f"{HA}/auth/login_flow",
        {
            "client_id": CLIENT,
            "handler": ["homeassistant", None],
            "redirect_uri": f"{HA}/?auth_callback=1",
        },
    )
    flow_id = flow["flow_id"]
    step = post(
        f"{HA}/auth/login_flow/{flow_id}",
        {
            "client_id": CLIENT,
            "username": USER,
            "password": PASSWORD,
        },
    )
    if step.get("type") != "create_entry":
        print(json.dumps(step), file=sys.stderr)
        return 1
    code = step["result"]
    # exchange
    data = (
        f"grant_type=authorization_code&code={code}"
        f"&client_id={urllib.parse.quote(CLIENT)}"
    )
    req = urllib.request.Request(
        f"{HA}/auth/token",
        data=data.encode(),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        tok = json.loads(resp.read().decode())
    access = tok["access_token"]
    out = Path(__file__).resolve().parents[1] / ".local" / "ha_token.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(access, encoding="utf-8")
    print(access)
    return 0


if __name__ == "__main__":
    import urllib.parse

    try:
        raise SystemExit(main())
    except urllib.error.HTTPError as e:
        print(e.read().decode(), file=sys.stderr)
        raise SystemExit(1)
