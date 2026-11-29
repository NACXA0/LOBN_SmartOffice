from __future__ import annotations

from pathlib import Path

import pytest

from app.ai_client import AiClient
from app.http_throttle import SlidingWindowLimiter
from app.store import GalleryStore


@pytest.fixture
def store(tmp_path: Path) -> GalleryStore:
    return GalleryStore(tmp_path / "tob.sqlite3")


def test_assets_filtered_query(store: GalleryStore) -> None:
    store.upsert_asset("t1", name="灭火器", space_id="room_a", status="active")
    store.upsert_asset("t2", name="投影", space_id="room_b", status="lost")
    assert len(store.list_assets(space_id="room_a")) == 1
    assert store.list_assets(status="lost")[0]["tag_id"] == "t2"
    assert store.list_assets(q="灭火")[0]["tag_id"] == "t1"


def test_ai_settings_runtime(store: GalleryStore) -> None:
    ai = AiClient(base_url="", api_key="", model="m1")
    assert not ai.configured
    saved = store.set_ai_settings(
        {"enabled": True, "base_url": "http://llm.local/v1", "model": "mini", "per_minute": 3, "per_day": 50}
    )
    ai.apply_runtime(saved)
    assert ai.configured
    assert ai.model == "mini"
    assert ai.bucket.per_minute == 3.0
    ai.apply_runtime({"enabled": False})
    assert not ai.configured


def test_scene_device_heartbeat_and_stale(store: GalleryStore) -> None:
    store.upsert_scene(
        "classroom_a",
        name="消防教室A",
        kind="classroom",
        space_ids=["room_a"],
    )
    store.upsert_scene_device("panel-1", scene_id="classroom_a", name="前台屏", kind="panel")
    d = store.touch_scene_device("panel-1", status={"app": "fire-ui", "version": "1.2"}, online=True)
    assert d["online"] is True
    assert d["status"]["app"] == "fire-ui"
    # 强制过期
    store._conn.execute("UPDATE scene_devices SET last_seen_at=0 WHERE id=?", ("panel-1",))
    store._conn.commit()
    n = store.mark_devices_stale(stale_after_sec=30)
    assert n >= 1
    assert store.get_scene_device("panel-1")["online"] is False


def test_sliding_window_limiter() -> None:
    lim = SlidingWindowLimiter(limit=3, window_sec=60)
    assert lim.allow("a")
    assert lim.allow("a")
    assert lim.allow("a")
    assert not lim.allow("a")
    assert lim.allow("b")


def test_list_persons_hard_cap(store: GalleryStore) -> None:
    for i in range(12):
        store.upsert_person(f"u{i}", f"U{i}", "accepted", enabled=True)
    rows = store.list_persons(limit=5)
    assert len(rows) == 5
