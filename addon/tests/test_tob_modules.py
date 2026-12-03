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
    store.upsert_asset("t1", name="灭火器", space_id="room_a", status="active", category="消防")
    store.upsert_asset("t2", name="投影", space_id="room_b", status="lost", category="教具")
    store.upsert_asset("t3", name="闲置椅", space_id="room_a", status="idle", category="家具")
    assert len(store.list_assets(space_id="room_a")) == 2
    assert store.list_assets(status="lost")[0]["tag_id"] == "t2"
    assert store.list_assets(q="灭火")[0]["tag_id"] == "t1"
    assert store.list_assets(category="教具")[0]["tag_id"] == "t2"
    assert store.list_assets(status="idle")[0]["tag_id"] == "t3"
    assert store.get_asset("t1")["category"] == "消防"
    assert store.get_asset("t1")["serial"] == ""


def test_person_kind_filter(store: GalleryStore) -> None:
    store.upsert_person("s1", "员工甲", "accepted", enabled=True, person_kind="staff")
    store.upsert_person("v1", "访客乙", "accepted", enabled=True, person_kind="visitor")
    store.upsert_person("u1", "学员丙", "accepted", enabled=True, person_kind="student")
    store.upsert_person("x1", "陌生人", "pending", enabled=False, person_kind="stranger")
    staff = store.list_persons(person_kind="staff")
    assert all(p.person_kind == "staff" for p in staff)
    assert len(staff) == 1
    visitors = store.list_persons(person_kind="visitor", limit=10)
    assert len(visitors) == 1 and visitors[0].user_id == "v1"
    # kind + scope 组合仍走 SQL LIMIT
    sighted_staff = store.list_persons(scope="sighted", person_kind="staff", limit=5)
    assert len(sighted_staff) <= 5
    found = store.search_persons("访客", person_kind="visitor", limit=10)
    assert len(found) == 1


def test_asset_events_on_upsert_delete(store: GalleryStore) -> None:
    store.upsert_asset("cam1", name="相机", space_id="r1", status="active", actor="dev")
    evs = store.list_asset_events("cam1")
    assert len(evs) == 1
    assert evs[0]["action"] == "create"
    store.upsert_asset("cam1", name="相机", space_id="r2", status="idle", category="影像", actor="dev")
    evs = store.list_asset_events("cam1")
    assert len(evs) >= 2
    assert evs[0]["action"] == "update"
    assert store.delete_asset("cam1", actor="dev")
    deleted = store.list_asset_events("cam1")
    assert deleted[0]["action"] == "delete"


def test_activity_bounded_union(store: GalleryStore) -> None:
    for i in range(5):
        store.upsert_asset(f"a{i}", name=f"物{i}", status="active")
    store.insert_alert(space_id="door", kind="stranger", severity="warn", title="门口陌生人")
    # access_ledger 可能为空；activity 仍应有界返回
    items = store.list_activity(limit=3, per_source=10)
    assert len(items) <= 3
    only_asset = store.list_activity(kind="asset", limit=10)
    assert all(r["kind"] == "asset" for r in only_asset)
    only_alert = store.list_activity(kind="alert", limit=10)
    assert all(r["kind"] == "alert" for r in only_alert)
    assert len(only_alert) >= 1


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
