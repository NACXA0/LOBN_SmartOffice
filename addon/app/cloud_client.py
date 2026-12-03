"""SmartOffice → 云端 /internal（HMAC-B）。逻辑对齐过渡期 lobn_office.cloud_client。"""

from __future__ import annotations

import json
import logging
from typing import Any

import httpx

from .cloud_hmac import make_headers

_LOGGER = logging.getLogger(__name__)


class CloudClient:
    def __init__(
        self,
        base_url: str,
        hmac_secret: str,
        *,
        store_id: int = 1,
        http: httpx.AsyncClient | None = None,
    ) -> None:
        self.base_url = (base_url or "").rstrip("/")
        self.secret = hmac_secret or ""
        self.store_id = int(store_id or 1)
        self._http = http
        self._owns_http = http is None

    @property
    def configured(self) -> bool:
        return bool(self.base_url and self.secret)

    def _headers(self, method: str, path: str, body: bytes) -> dict[str, str]:
        h = make_headers(self.secret, method, path, body, store_id=self.store_id)
        if body:
            h["Content-Type"] = "application/json"
        return h

    async def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return self._http
        self._http = httpx.AsyncClient(timeout=10.0)
        return self._http

    async def aclose(self) -> None:
        if self._owns_http and self._http is not None:
            await self._http.aclose()
            self._http = None

    async def pull_pending_grants(self, within_minutes: int = 120) -> list[dict[str, Any]]:
        if not self.configured:
            return []
        path = "/internal/grants/pending"
        headers = self._headers("GET", path, b"")
        try:
            client = await self._client()
            resp = await client.get(
                f"{self.base_url}{path}",
                params={"within_minutes": within_minutes},
                headers=headers,
            )
            if resp.status_code >= 300:
                _LOGGER.warning("pull grants HTTP %s", resp.status_code)
                return []
            return list((resp.json() or {}).get("items") or [])
        except Exception:
            _LOGGER.exception("pull grants failed")
            return []

    async def ack_grant(self, grant_id: str, *, result: str, command_id: str = "") -> bool:
        if not self.configured or not grant_id:
            return False
        path = f"/internal/grants/{grant_id}/ack"
        body = json.dumps(
            {"result": result, "command_id": command_id, "correlation_id": grant_id},
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode()
        headers = self._headers("POST", path, body)
        try:
            client = await self._client()
            resp = await client.post(f"{self.base_url}{path}", headers=headers, content=body)
            return resp.status_code < 300
        except Exception:
            _LOGGER.exception("ack grant failed %s", grant_id)
            return False

    async def pull_door_requests(self) -> list[dict[str, Any]]:
        if not self.configured:
            return []
        path = "/internal/door/requests/pending"
        headers = self._headers("GET", path, b"")
        try:
            client = await self._client()
            resp = await client.get(f"{self.base_url}{path}", headers=headers)
            if resp.status_code >= 300:
                return []
            return list((resp.json() or {}).get("items") or [])
        except Exception:
            _LOGGER.exception("pull door requests failed")
            return []

    async def consume_door_request(
        self,
        request_id: str | int,
        result: str = "opened",
        *,
        command_id: str | None = None,
        passage_people: int | None = None,
        passage_strangers: int | None = None,
    ) -> bool:
        if not self.configured:
            return False
        path = f"/internal/door/requests/{request_id}/consume"
        payload: dict[str, Any] = {"result": result}
        if command_id is not None:
            payload["command_id"] = command_id
        if passage_people is not None:
            payload["passage_people"] = int(passage_people)
        if passage_strangers is not None:
            payload["passage_strangers"] = int(passage_strangers)
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        headers = self._headers("POST", path, body)
        try:
            client = await self._client()
            resp = await client.post(f"{self.base_url}{path}", headers=headers, content=body)
            return resp.status_code < 300
        except Exception:
            _LOGGER.exception("consume door request failed id=%s", request_id)
            return False

    async def report_door_status(
        self,
        room_id: int = 1,
        *,
        inner_status: str | None = None,
        gate_status: str | None = None,
        gate_connected: bool | None = None,
    ) -> bool:
        if not self.configured:
            return False
        path = "/internal/doors/status"
        payload: dict[str, Any] = {"room_id": int(room_id)}
        if inner_status is not None:
            payload["inner_status"] = inner_status
        if gate_status is not None:
            payload["gate_status"] = gate_status
        if gate_connected is not None:
            payload["gate_connected"] = bool(gate_connected)
        body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        headers = self._headers("POST", path, body)
        try:
            client = await self._client()
            resp = await client.post(f"{self.base_url}{path}", headers=headers, content=body)
            return resp.status_code < 300
        except Exception:
            _LOGGER.exception("report door status failed")
            return False

    async def send_heartbeat(
        self,
        door_adapter: str = "mqtt",
        hot_persons: int = 0,
        version: str = "smartoffice",
    ) -> bool:
        if not self.configured:
            return False
        path = "/internal/center/heartbeat"
        body = json.dumps(
            {
                "door_adapter": door_adapter,
                "hot_persons": int(hot_persons),
                "version": version,
            },
            ensure_ascii=False,
            separators=(",", ":"),
        ).encode()
        headers = self._headers("POST", path, body)
        try:
            client = await self._client()
            resp = await client.post(f"{self.base_url}{path}", headers=headers, content=body)
            return resp.status_code < 300
        except Exception:
            _LOGGER.exception("heartbeat failed")
            return False

    async def push_door_sighting(self, *, user_id: int | str, target: str = "gate") -> bool:
        if not self.configured:
            return False
        try:
            uid = int(user_id)
        except (TypeError, ValueError):
            return False
        if uid < 1:
            return False
        path = "/internal/door/sighting"
        tgt = target if target in ("gate", "inner") else "gate"
        body = json.dumps({"user_id": uid, "target": tgt}, ensure_ascii=False, separators=(",", ":")).encode()
        headers = self._headers("POST", path, body)
        try:
            client = await self._client()
            resp = await client.post(f"{self.base_url}{path}", headers=headers, content=body)
            return resp.status_code < 300
        except Exception:
            _LOGGER.exception("push sighting failed user=%s", user_id)
            return False
