from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.cloud_client import CloudClient
from app.cloud_hmac import make_headers, sign
from app.policy.cloud_door import CloudDoorAdapter
from app.store import GalleryStore


def test_make_headers_stable_shape():
    h = make_headers("sec", "GET", "/internal/grants/pending", b"", store_id=1)
    assert h["X-Lobn-Store-Id"] == "1"
    assert len(h["X-Lobn-Signature"]) == 64
    expected = sign(
        "sec",
        h["X-Lobn-Timestamp"],
        h["X-Lobn-Nonce"],
        "GET",
        "/internal/grants/pending",
        b"",
    )
    assert h["X-Lobn-Signature"] == expected


class _FakeArbiter:
    def __init__(self) -> None:
        self.calls = []

    async def apply(self, req):
        self.calls.append(req)
        return SimpleNamespace(result="grant", reason="ok", command_id="cmd1")


class _FakeCloud(CloudClient):
    def __init__(self) -> None:
        super().__init__("https://example.test", "secret", store_id=1)
        self.consumed = []
        self.heartbeats = 0
        self.reports = []

    async def pull_door_requests(self):
        return [
            {
                "request_id": 9,
                "user_id": "42",
                "target": "gate",
                "grant_id": "g1",
            }
        ]

    async def consume_door_request(self, request_id, result="opened", **kwargs):
        self.consumed.append((request_id, result, kwargs.get("command_id")))
        return True

    async def send_heartbeat(self, **kwargs):
        self.heartbeats += 1
        return True

    async def report_door_status(self, room_id=1, **kwargs):
        self.reports.append((room_id, kwargs))
        return True


@pytest.fixture
def store(tmp_path: Path) -> GalleryStore:
    return GalleryStore(tmp_path / "cloud.sqlite3")


def test_cloud_door_pull_consume(store: GalleryStore) -> None:
    settings = SimpleNamespace(door_node="front_gate", school_id=1)
    arb = _FakeArbiter()
    cloud = _FakeCloud()
    adapter = CloudDoorAdapter(store, settings, arb, cloud)  # type: ignore[arg-type]

    n = asyncio.run(adapter.pull_once())
    assert n == 1
    assert arb.calls and arb.calls[0].source == "cloud_button"
    assert cloud.consumed == [(9, "opened", "cmd1")]


def test_cloud_door_state_report(store: GalleryStore) -> None:
    settings = SimpleNamespace(door_node="front_gate", school_id=1)
    arb = _FakeArbiter()
    cloud = _FakeCloud()
    adapter = CloudDoorAdapter(store, settings, arb, cloud)  # type: ignore[arg-type]

    async def _run() -> None:
        await adapter.on_door_state("front_gate", "open")
        await adapter.on_door_state("front_gate", "open")  # debounce

    asyncio.run(_run())
    assert len(cloud.reports) == 1
    assert cloud.reports[0][1].get("gate_status") == "open"
