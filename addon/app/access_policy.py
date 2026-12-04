"""门禁 access_mode 判定（与刷脸热路径分离，便于单测）。"""

from __future__ import annotations

from typing import Any


def evaluate_access_mode(
    access_mode: str,
    *,
    armed: bool = False,
    has_schedule_window: bool = False,
) -> tuple[bool, str | None]:
    """返回 (允许进入 grant 流程, deny/skip reason)。

    - face: 始终允许继续（后续仍走识别/空间权限）
    - always_open: 跳过 grant（reason=always_open）
    - schedule: 无活跃策略窗口则拒绝
    - armed_only: 未布防则拒绝
    """
    mode = (access_mode or "face").strip().lower()
    if mode == "always_open":
        return False, "always_open"
    if mode == "schedule":
        if not has_schedule_window:
            return False, "no_schedule_window"
        return True, None
    if mode == "armed_only":
        if not armed:
            return False, "not_armed"
        return True, None
    return True, None


def space_has_active_windows(store: Any, space_id: str, door: str | None = None) -> bool:
    windows = store.active_policy_windows(space_id=space_id) or []
    if windows:
        return True
    if door and door != space_id:
        return bool(store.active_policy_windows(space_id=door))
    return False
