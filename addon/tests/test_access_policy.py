from __future__ import annotations

from pathlib import Path

import pytest

from app.access_policy import evaluate_access_mode, space_has_active_windows
from app.store import GalleryStore


@pytest.mark.parametrize(
    "mode,armed,windows,ok,reason",
    [
        ("face", False, False, True, None),
        ("always_open", True, True, False, "always_open"),
        ("schedule", False, False, False, "no_schedule_window"),
        ("schedule", False, True, True, None),
        ("armed_only", False, True, False, "not_armed"),
        ("armed_only", True, False, True, None),
    ],
)
def test_evaluate_access_mode(mode, armed, windows, ok, reason):
    allow, why = evaluate_access_mode(mode, armed=armed, has_schedule_window=windows)
    assert allow is ok
    assert why == reason


def test_space_has_active_windows(tmp_path: Path):
    store = GalleryStore(tmp_path / "t.sqlite3")
    store.ensure_default_spaces("gate", [])
    assert space_has_active_windows(store, "gate") is False
    import time

    store.upsert_policy_window(
        "p1",
        space_id="gate",
        subject_id="u1",
        subject_name="t",
        source="booking",
        window_start=time.time() - 10,
        window_end=time.time() + 600,
    )
    assert space_has_active_windows(store, "gate") is True
