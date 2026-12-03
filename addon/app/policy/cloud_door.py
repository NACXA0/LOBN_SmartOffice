"""小程序/云端开门队列 → AccessArbiter；心跳与门态上报（对齐 lobn_office 既有回路）。"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Any

from ..access import AccessArbiter, AccessRequest
from ..backoff import ExpBackoff
from ..cloud_client import CloudClient

_LOGGER = logging.getLogger(__name__)


class CloudDoorAdapter:
    def __init__(
        self,
        store: Any,
        settings: Any,
        arbiter: AccessArbiter,
        cloud: CloudClient,
        *,
        pull_interval_sec: float = 3.0,
        heartbeat_interval_sec: float = 60.0,
    ) -> None:
        self.store = store
        self.settings = settings
        self.arbiter = arbiter
        self.cloud = cloud
        self.pull_interval_sec = max(2.0, pull_interval_sec)
        self.heartbeat_interval_sec = max(30.0, heartbeat_interval_sec)
        self.backoff = ExpBackoff(base_sec=3.0, max_sec=60.0)
        self._pull_task: asyncio.Task | None = None
        self._hb_task: asyncio.Task | None = None
        self._last_door_report: dict[str, str] = {}

    @property
    def configured(self) -> bool:
        return self.cloud.configured

    async def start(self) -> None:
        if not self.configured:
            _LOGGER.info("cloud door adapter off (no cloud)")
            return
        self._pull_task = asyncio.create_task(self._pull_loop())
        self._hb_task = asyncio.create_task(self._heartbeat_loop())

    async def stop(self) -> None:
        for t in (self._pull_task, self._hb_task):
            if t:
                t.cancel()
                try:
                    await t
                except asyncio.CancelledError:
                    pass

    async def _pull_loop(self) -> None:
        await asyncio.sleep(2.0)
        while True:
            try:
                if self.backoff.ready():
                    n = await self.pull_once()
                    if n:
                        _LOGGER.info("cloud door consumed %s request(s)", n)
                    self.backoff.success()
            except asyncio.CancelledError:
                raise
            except Exception:
                delay = self.backoff.fail()
                _LOGGER.warning("cloud door pull failed; backoff %.0fs", delay)
            await asyncio.sleep(self.pull_interval_sec)

    async def _heartbeat_loop(self) -> None:
        await asyncio.sleep(5.0)
        while True:
            try:
                try:
                    persons = len(self.store.list_persons(limit=500))
                except Exception:
                    persons = 0
                await self.cloud.send_heartbeat(
                    door_adapter="mqtt",
                    hot_persons=persons,
                    version="smartoffice",
                )
            except asyncio.CancelledError:
                raise
            except Exception:
                _LOGGER.warning("cloud heartbeat failed", exc_info=True)
            await asyncio.sleep(self.heartbeat_interval_sec)

    async def pull_once(self) -> int:
        items = await self.cloud.pull_door_requests()
        n = 0
        door = str(getattr(self.settings, "door_node", None) or "front_gate")
        for item in items:
            request_id = item.get("request_id")
            if request_id is None:
                continue
            user_id = str(item.get("user_id") or item.get("subject_id") or "cloud")
            target = str(item.get("target") or "gate")
            req = AccessRequest(
                source="cloud_button",
                user_id=user_id,
                display_name=str(item.get("display_name") or user_id),
                door=door,
                detail={
                    "request_id": request_id,
                    "target": target,
                    "grant_id": item.get("grant_id"),
                    "source_adapter": "cloud_door",
                },
            )
            result = await self.arbiter.apply(req)
            action = "opened" if result.result == "grant" else str(result.reason or "drop")
            if result.reason == "door_cooldown":
                # 下一轮再试，勿 consume
                continue
            ok = await self.cloud.consume_door_request(
                request_id,
                result=action,
                command_id=result.command_id or None,
            )
            if ok:
                n += 1
        return n

    async def on_door_state(self, node: str, state: str) -> None:
        """MQTT home/<node>/door/state → 云端门态（防抖）。"""
        if not self.configured:
            return
        st = (state or "").strip().lower()
        if st not in ("open", "closed", "opening", "closing", "unknown", "disconnected"):
            if st in ("on", "true", "1"):
                st = "open"
            elif st in ("off", "false", "0"):
                st = "closed"
            else:
                return
        prev = self._last_door_report.get(node)
        if prev == st:
            return
        self._last_door_report[node] = st
        room_id = int(getattr(self.settings, "school_id", 1) or 1)
        # 约定：door_node 视作大门；其它节点报里门
        door_node = str(getattr(self.settings, "door_node", "") or "")
        if not door_node or node == door_node or node in ("front_gate", "gate"):
            await self.cloud.report_door_status(
                room_id,
                gate_status=st,
                gate_connected=st != "disconnected",
            )
        else:
            await self.cloud.report_door_status(room_id, inner_status=st)
