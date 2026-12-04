from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from .access import AccessRequest
from .auth import Actor, require_staff

router = APIRouter(tags=["office"])


class SpaceBody(BaseModel):
    id: str = ""
    name: str = ""
    kind: str = Field(default="room", pattern="^(door|room|passage)$")
    camera: str = ""
    door_node: str = ""
    polygon: list[list[float]] | None = None


class PolygonBody(BaseModel):
    polygon: list[list[float]] = Field(default_factory=list)


class OpenBody(BaseModel):
    note: str = Field(default="", max_length=200)
    user_id: str = "staff"


class ArmBody(BaseModel):
    armed: bool | None = None
    override: bool | None = None
    schedule: list[dict[str, Any]] | None = None


class AccessModeBody(BaseModel):
    access_mode: str = Field(default="face", pattern="^(face|schedule|always_open|armed_only)$")


class SceneBody(BaseModel):
    id: str = ""
    name: str = ""
    kind: str = "classroom"
    adapter: str = ""
    space_ids: list[str] = Field(default_factory=list)
    enabled: bool = True


class AssetBody(BaseModel):
    tag_id: str
    name: str = ""
    space_id: str = ""
    custodian: str = ""
    status: str = "active"
    category: str = ""
    serial: str = ""


class AllowlistBody(BaseModel):
    room: str
    force_empty: bool = False


class VisitorBody(BaseModel):
    person_kind: str = Field(default="visitor", pattern="^(staff|student|visitor)$")
    valid_until: float | None = None
    allowed_spaces: str = ""


class ExplainBody(BaseModel):
    record_id: int
    kind: str = Field(default="match", pattern="^(match|alert)$")


class AssistBody(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    session_id: str = "default"


class VlmBody(BaseModel):
    alert_id: int


@router.get("/api/spaces")
async def list_spaces(request: Request, actor: Actor = Depends(require_staff)) -> dict:
    return {"items": request.app.state.store.list_spaces()}


@router.post("/api/spaces")
async def create_space(body: SpaceBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    if not actor.is_admin and actor.kind != "dev":
        raise HTTPException(403, "admin_required")
    space_id = (body.id or body.door_node or body.name or "").strip().replace(" ", "_")
    if not space_id:
        raise HTTPException(400, "id_required")
    item = request.app.state.store.upsert_space(
        space_id,
        name=body.name or space_id,
        kind=body.kind,
        camera=body.camera,
        door_node=body.door_node or (space_id if body.kind == "door" else ""),
        polygon=body.polygon,
    )
    return item


@router.get("/api/spaces/{space_id}")
async def space_detail(space_id: str, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    s = request.app.state.store.get_space(space_id)
    if not s:
        raise HTTPException(404, "not_found")
    s["windows"] = request.app.state.store.next_policy_windows(space_id=space_id, limit=5)
    s["arming_plan"] = request.app.state.store.get_arming_plan(space_id)
    s["alerts"] = request.app.state.store.list_alerts(limit=10, space_id=space_id, acked=False)
    return s


@router.patch("/api/spaces/{space_id}")
async def patch_space(
    space_id: str, body: SpaceBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")
    return request.app.state.store.upsert_space(
        space_id,
        name=body.name,
        kind=body.kind,
        camera=body.camera,
        door_node=body.door_node,
        polygon=body.polygon,
    )


@router.put("/api/spaces/{space_id}/polygon")
async def set_polygon(
    space_id: str, body: PolygonBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")
    request.app.state.store.set_space_polygon(space_id, body.polygon)
    return request.app.state.store.get_space(space_id) or {}


class RegionItem(BaseModel):
    id: str = ""
    name: str = ""
    points: list[list[float]] = Field(default_factory=list)


class RegionsBody(BaseModel):
    zones: list[RegionItem] | None = None
    motion_masks: list[RegionItem] | None = None
    object_masks: list[RegionItem] | None = None


class VisionCfgBody(BaseModel):
    motion_cfg: dict[str, Any] | None = None
    track_cfg: dict[str, Any] | None = None
    audio_cfg: dict[str, Any] | None = None


@router.put("/api/spaces/{space_id}/regions")
async def set_regions(
    space_id: str, body: RegionsBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")

    def _dump(items: list[RegionItem] | None) -> list | None:
        if items is None:
            return None
        out = []
        for i, it in enumerate(items):
            out.append(
                {
                    "id": it.id or f"r{i+1}",
                    "name": it.name or it.id or f"区域{i+1}",
                    "points": it.points,
                }
            )
        return out

    try:
        return request.app.state.store.set_space_regions(
            space_id,
            zones=_dump(body.zones),
            motion_masks=_dump(body.motion_masks),
            object_masks=_dump(body.object_masks),
        )
    except KeyError:
        raise HTTPException(404, "not_found") from None


@router.patch("/api/spaces/{space_id}/vision")
async def patch_vision(
    space_id: str, body: VisionCfgBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")
    try:
        return request.app.state.store.set_space_vision_cfg(
            space_id,
            motion_cfg=body.motion_cfg,
            track_cfg=body.track_cfg,
            audio_cfg=body.audio_cfg,
        )
    except KeyError:
        raise HTTPException(404, "not_found") from None


@router.get("/api/vision/labels")
async def vision_labels(actor: Actor = Depends(require_staff)) -> dict:
    from .detect.labels import COCO_LABELS, DEFAULT_TRACK_LABELS, LABEL_ZH, label_display

    return {
        "items": COCO_LABELS,
        "defaults": DEFAULT_TRACK_LABELS,
        "zh": {k: LABEL_ZH[k] for k in COCO_LABELS if k in LABEL_ZH},
        "catalog": [{"id": k, "zh": label_display(k)} for k in COCO_LABELS],
    }


@router.post("/api/spaces/{space_id}/open")
async def manual_open(
    space_id: str, body: OpenBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    space = request.app.state.store.get_space(space_id)
    door = (space or {}).get("door_node") or space_id
    req = AccessRequest(
        source="staff_manual",
        user_id=body.user_id or actor.id,
        display_name=actor.id,
        door=door,
        detail={"note": body.note, "actor": actor.id, "space_id": space_id},
    )
    result = await request.app.state.arbiter.apply(req)
    return {
        "ok": result.result == "grant",
        "result": result.result,
        "reason": result.reason,
        "command_id": result.command_id,
    }


@router.put("/api/spaces/{space_id}/access-mode")
async def set_access_mode(
    space_id: str, body: AccessModeBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")
    return request.app.state.store.set_space_access_mode(space_id, body.access_mode)


@router.get("/api/scenes")
async def list_scenes(request: Request, actor: Actor = Depends(require_staff)) -> dict:
    return {"items": request.app.state.store.list_scenes()}


@router.post("/api/scenes")
async def upsert_scene(body: SceneBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    sid = (body.id or body.name or "").strip()
    if not sid:
        raise HTTPException(400, "id_required")
    return request.app.state.store.upsert_scene(
        sid,
        name=body.name or sid,
        kind=body.kind,
        adapter=body.adapter,
        space_ids=body.space_ids,
        enabled=body.enabled,
    )


@router.get("/api/scenes/{scene_id}")
async def scene_detail(scene_id: str, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    sc = request.app.state.store.get_scene(scene_id)
    if not sc:
        raise HTTPException(404, "not_found")
    spaces = request.app.state.store.list_spaces_for_scene(scene_id)
    visits = request.app.state.store.list_visits_for_spaces([s["id"] for s in spaces], limit=30)
    return {**sc, "spaces": spaces, "recent_visits": visits}


class SceneBootstrapBody(BaseModel):
    """一键登记教室总控：ESP 门控 + DHT11 + 空间摄像头。"""

    space_id: str = ""
    include_camera: bool = True
    include_climate: bool = True
    include_door: bool = True


@router.post("/api/scenes/{scene_id}/bootstrap")
async def bootstrap_scene(
    scene_id: str, body: SceneBootstrapBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    store = request.app.state.store
    sc = store.get_scene(scene_id)
    if not sc:
        raise HTTPException(404, "not_found")
    spaces = store.list_spaces()
    space_id = (body.space_id or "").strip()
    if not space_id:
        bound = list(sc.get("space_ids") or [])
        space_id = bound[0] if bound else (spaces[0]["id"] if spaces else "")
    if not space_id or not store.get_space(space_id):
        raise HTTPException(400, "space_required")
    ids = list(dict.fromkeys([*(sc.get("space_ids") or []), space_id]))
    store.upsert_scene(
        scene_id,
        name=str(sc.get("name") or scene_id),
        kind=str(sc.get("kind") or "fire_classroom"),
        adapter=str(sc.get("adapter") or "local"),
        space_ids=ids,
        enabled=bool(sc.get("enabled", True)),
    )
    space = store.get_space(space_id) or {}
    # 门口空间缺摄像头时补默认监控源（与 options.door_cameras 对齐）
    if body.include_camera and not space.get("camera"):
        cams = list(getattr(request.app.state.settings, "door_cameras", None) or [])
        cam = cams[0] if cams else "front_desk"
        store.upsert_space(
            space_id,
            name=str(space.get("name") or space_id),
            kind=str(space.get("kind") or "door"),
            camera=cam,
            door_node=str(space.get("door_node") or space_id),
        )
        space = store.get_space(space_id) or space
    from .topology import PRESET_CLASSROOM_S3, ensure_camera_channels_spec, merge_config

    created: list[dict] = []
    esp_id = f"esp-{space_id}"
    esp = store.upsert_scene_device(
        esp_id,
        scene_id=scene_id,
        space_id=space_id,
        name=f"{space.get('name') or space_id} 总控 ESP",
        kind="esp",
        protocol="mqtt",
        host_id="",
        config={
            "preset": PRESET_CLASSROOM_S3["id"],
            "board": "esp32-s3",
            "pins": dict(PRESET_CLASSROOM_S3["pins"]),
        },
    )
    created.append(esp)
    # 兼容旧 id：若曾登记 esp-*-door 作为主机，迁移子设备到 esp_id 后删除旧主机
    legacy = store.get_scene_device(f"esp-{space_id}-door")
    if legacy and legacy.get("kind") in ("esp", "controller", "door") and legacy["id"] != esp_id:
        for d in store.list_scene_devices(scene_id=scene_id, limit=500):
            if d.get("host_id") == legacy["id"]:
                store.attach_scene_device(d["id"], esp_id)
        store.delete_scene_device(legacy["id"])
    if body.include_door:
        created.append(
            store.upsert_scene_device(
                f"esp-{space_id}-relay",
                scene_id=scene_id,
                space_id=space_id,
                name=f"{space.get('name') or space_id} 门控",
                kind="relay",
                protocol="mqtt",
                host_id=esp_id,
                config=merge_config(
                    {"pins": {"relay": PRESET_CLASSROOM_S3["pins"]["relay"]}, "preset": PRESET_CLASSROOM_S3["id"]},
                    kind="relay",
                ),
            )
        )
        created.append(
            store.upsert_scene_device(
                f"esp-{space_id}-contact",
                scene_id=scene_id,
                space_id=space_id,
                name=f"{space.get('name') or space_id} 门磁",
                kind="contact",
                protocol="mqtt",
                host_id=esp_id,
                config=merge_config(
                    {"pins": {"contact": PRESET_CLASSROOM_S3["pins"]["contact"]}, "preset": PRESET_CLASSROOM_S3["id"]},
                    kind="contact",
                ),
            )
        )
    if body.include_climate:
        created.append(
            store.upsert_scene_device(
                f"esp-{space_id}-climate",
                scene_id=scene_id,
                space_id=space_id,
                name=f"{space.get('name') or space_id} DHT11",
                kind="climate",
                protocol="mqtt",
                host_id=esp_id,
                config=merge_config(
                    {"pins": {"dht": PRESET_CLASSROOM_S3["pins"]["dht"]}, "preset": PRESET_CLASSROOM_S3["id"]},
                    kind="climate",
                ),
            )
        )
    if body.include_camera and space.get("camera"):
        cam_id = f"cam-{space['camera']}"
        cam = store.upsert_scene_device(
            cam_id,
            scene_id=scene_id,
            space_id=space_id,
            name=f"监控 {space['camera']}",
            kind="camera",
            protocol="mqtt",
            host_id="",
            config={"camera": space["camera"]},
        )
        created.append(cam)
        for spec in ensure_camera_channels_spec(cam):
            created.append(
                store.upsert_scene_device(
                    spec["id"],
                    scene_id=spec["scene_id"],
                    space_id=spec["space_id"],
                    name=spec["name"],
                    kind=spec["kind"],
                    protocol=spec["protocol"],
                    host_id=spec["host_id"],
                    config=spec["config"],
                )
            )
    return {
        "ok": True,
        "scene_id": scene_id,
        "space_id": space_id,
        "space_ids": ids,
        "devices": created,
    }


@router.post("/api/spaces/{space_id}/arm")
async def set_arm(space_id: str, body: ArmBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    if not request.app.state.store.get_space(space_id):
        raise HTTPException(404, "not_found")
    if body.schedule is not None:
        request.app.state.store.set_arming_plan(space_id, body.schedule)
    if body.override is not None:
        request.app.state.store.set_space_armed(space_id, bool(body.override), override=bool(body.override))
    elif body.armed is not None:
        request.app.state.store.set_space_armed(space_id, body.armed)
    return request.app.state.store.get_space(space_id) or {}


@router.get("/api/spaces/{space_id}/preview.jpg")
async def space_preview(space_id: str, request: Request, actor: Actor = Depends(require_staff)):
    from fastapi.responses import Response

    space = request.app.state.store.get_space(space_id)
    if not space or not space.get("camera"):
        raise HTTPException(404, "no_camera")
    from .go2rtc import grab_jpeg_frames

    frames = await grab_jpeg_frames(request.app.state.settings.go2rtc_url, space["camera"], count=1)
    if not frames:
        raise HTTPException(503, "frame_unavailable")
    from PIL import Image
    import io

    rgb = frames[0][:, :, ::-1]
    img = Image.fromarray(rgb)
    bio = io.BytesIO()
    img.save(bio, format="JPEG", quality=80)
    return Response(bio.getvalue(), media_type="image/jpeg")


@router.get("/api/alerts")
async def list_alerts(
    request: Request,
    acked: bool | None = None,
    kind: str | None = None,
    space_id: str | None = None,
    limit: int = 50,
    actor: Actor = Depends(require_staff),
) -> dict:
    return {
        "items": request.app.state.store.list_alerts(
            limit=min(200, max(1, limit)),
            acked=acked,
            kind=kind,
            space_id=space_id,
        )
    }


@router.post("/api/alerts/{alert_id}/ack")
async def ack_alert(alert_id: int, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    ok = request.app.state.store.ack_alert(alert_id)
    if not ok:
        raise HTTPException(404, "not_found")
    return {"ok": True}


@router.get("/api/assets")
async def list_assets(
    request: Request,
    space_id: str | None = None,
    status: str | None = None,
    category: str | None = None,
    q: str | None = None,
    limit: int = 200,
    actor: Actor = Depends(require_staff),
) -> dict:
    return {
        "items": request.app.state.store.list_assets(
            limit=min(1000, max(1, limit)),
            space_id=space_id or None,
            status=status or None,
            category=category or None,
            q=q or None,
        )
    }


@router.post("/api/assets")
async def upsert_asset(body: AssetBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    status = body.status if body.status in ("active", "idle", "lost", "retired") else "active"
    return request.app.state.store.upsert_asset(
        body.tag_id.strip(),
        name=body.name,
        space_id=body.space_id,
        custodian=body.custodian,
        status=status,
        category=body.category,
        serial=body.serial,
        actor=actor.id or actor.kind,
    )


@router.delete("/api/assets/{tag_id}")
async def delete_asset(tag_id: str, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    request.app.state.store.delete_asset(tag_id, actor=actor.id or actor.kind)
    return {"ok": True}


@router.get("/api/assets/{tag_id}/events")
async def asset_events(
    tag_id: str, request: Request, limit: int = 40, actor: Actor = Depends(require_staff)
) -> dict:
    return {
        "items": request.app.state.store.list_asset_events(
            tag_id=tag_id, limit=min(100, max(1, limit))
        )
    }


@router.post("/api/assets/publish-allowlist")
async def publish_allowlist(
    body: AllowlistBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    """白名单只由此接口显式触发，不开放任意 MQTT 直发。"""
    if not actor.is_admin and actor.kind != "dev":
        raise HTTPException(403, "admin_required")
    result = await request.app.state.assets.publish_allowlist(body.room, force_empty=body.force_empty)
    if result.get("ok"):
        request.app.state.store.insert_asset_event(
            "",
            "publish_allowlist",
            actor=actor.id or actor.kind,
            detail={"room": body.room, "rev": result.get("rev"), "tags": result.get("tags") or []},
        )
    if not result.get("ok") and result.get("reason") == "empty_needs_force":
        raise HTTPException(400, "empty_needs_force")
    return result


@router.get("/api/activity")
async def list_activity(
    request: Request,
    kind: str | None = None,
    limit: int = 200,
    actor: Actor = Depends(require_staff),
) -> dict:
    """行为日志：通行 + 告警 + 资产事件，有界 UNION。"""
    k = kind if kind in ("access", "alert", "asset") else None
    items = request.app.state.store.list_activity(kind=k, limit=min(500, max(1, limit)))
    return {"items": items, "kind": k or "all"}


@router.get("/api/policy/windows")
async def policy_windows(
    request: Request, space_id: str | None = None, actor: Actor = Depends(require_staff)
) -> dict:
    return {
        "items": request.app.state.store.next_policy_windows(space_id=space_id, limit=30),
        "overlapping": request.app.state.store.overlapping_policy_spaces(),
    }


@router.post("/api/persons/{user_id}/visitor")
async def set_visitor(
    user_id: str, body: VisitorBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_person(user_id):
        raise HTTPException(404, "not_found")
    request.app.state.store.set_person_visitor(
        user_id,
        person_kind=body.person_kind,
        valid_until=body.valid_until,
        allowed_spaces=body.allowed_spaces,
    )
    p = request.app.state.store.get_person(user_id)
    return {
        "user_id": p.user_id,
        "person_kind": p.person_kind,
        "valid_until": p.valid_until,
        "allowed_spaces": p.allowed_spaces,
    }


@router.get("/api/ai/status")
async def ai_status(request: Request, actor: Actor = Depends(require_staff)) -> dict:
    ai = request.app.state.ai
    runtime = request.app.state.store.get_ai_settings()
    return {
        "configured": bool(ai and ai.configured),
        "model": getattr(ai, "model", ""),
        "base_url": getattr(ai, "base_url", "") if ai else "",
        "enabled": bool(getattr(ai, "_enabled", True)) if ai else False,
        "per_minute": float(getattr(getattr(ai, "bucket", None), "per_minute", 0) or 0) if ai else 0,
        "per_day": float(getattr(getattr(ai, "bucket", None), "per_day", 0) or 0) if ai else 0,
        "has_api_key": bool(getattr(ai, "api_key", "")) if ai else False,
        "runtime": {k: runtime.get(k) for k in ("enabled", "model", "base_url", "per_minute", "per_day") if k in runtime},
    }


class AiSettingsBody(BaseModel):
    enabled: bool | None = None
    base_url: str | None = None
    api_key: str | None = None
    model: str | None = None
    per_minute: float | None = Field(default=None, ge=0.5, le=120)
    per_day: float | None = Field(default=None, ge=1, le=10000)


@router.get("/api/ai/settings")
async def get_ai_settings(request: Request, actor: Actor = Depends(require_staff)) -> dict:
    return await ai_status(request, actor)


@router.put("/api/ai/settings")
async def put_ai_settings(
    body: AiSettingsBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    if not actor.is_admin and actor.kind != "dev":
        raise HTTPException(403, "admin_required")
    patch = body.model_dump(exclude_none=True)
    # 空 api_key 表示不改；显式 "-" 清空
    if "api_key" in patch and patch["api_key"] == "":
        patch.pop("api_key")
    if patch.get("api_key") == "-":
        patch["api_key"] = ""
    saved = request.app.state.store.set_ai_settings(patch)
    ai = request.app.state.ai
    if ai:
        ai.apply_runtime(saved)
    return await ai_status(request, actor)


class SceneDeviceBody(BaseModel):
    id: str
    scene_id: str = ""
    space_id: str = ""
    name: str = ""
    kind: str = Field(
        default="panel",
        pattern="^(panel|controller|esp|sensor|climate|camera|door|relay|contact|pir|rfid|button|channel|custom)$",
    )
    protocol: str = Field(default="mqtt", pattern="^(mqtt|http)$")
    host_id: str = ""
    config: dict[str, Any] = Field(default_factory=dict)


class DeviceAttachBody(BaseModel):
    host_id: str = ""


class DeviceSaveBody(BaseModel):
    """整批保存拓扑草稿。"""

    scene_id: str
    devices: list[SceneDeviceBody] = Field(default_factory=list)
    delete_ids: list[str] = Field(default_factory=list)


class DeviceHeartbeatBody(BaseModel):
    status: dict[str, Any] = Field(default_factory=dict)
    online: bool = True
    scene_id: str = ""
    space_id: str = ""
    name: str = ""
    kind: str = ""


class SceneEspBody(BaseModel):
    space_id: str = ""
    name: str = ""


@router.get("/api/devices")
async def list_devices(
    request: Request,
    scene_id: str | None = None,
    space_id: str | None = None,
    limit: int = 200,
    actor: Actor = Depends(require_staff),
) -> dict:
    store = request.app.state.store
    store.mark_devices_stale(stale_after_sec=120.0)
    return {
        "items": store.list_scene_devices(
            scene_id=scene_id or None,
            space_id=space_id or None,
            limit=min(500, max(1, limit)),
        )
    }


@router.post("/api/devices")
async def upsert_device(
    body: SceneDeviceBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    from .topology import (
        MAX_DEVICES_PER_SCENE,
        find_gpio_conflicts,
        normalize_kind,
        validate_attach,
    )

    did = body.id.strip()
    if not did:
        raise HTTPException(400, "id_required")
    store = request.app.state.store
    kind = normalize_kind(body.kind)
    scene_id = body.scene_id.strip()
    if scene_id:
        existing = store.list_scene_devices(scene_id=scene_id, limit=500)
        if not store.get_scene_device(did) and len(existing) >= MAX_DEVICES_PER_SCENE:
            raise HTTPException(400, "scene_device_limit")
        hosts = {d["id"]: d for d in existing}
        probe = {"id": did, "kind": kind, "host_id": body.host_id}
        err = validate_attach(device=probe, host_id=body.host_id, hosts=hosts)
        if err:
            raise HTTPException(400, err)
    row = store.upsert_scene_device(
        did,
        scene_id=body.scene_id,
        space_id=body.space_id,
        name=body.name,
        kind=kind,
        protocol=body.protocol,
        host_id=body.host_id,
        config=body.config or {},
    )
    if scene_id:
        conflicts = find_gpio_conflicts(store.list_scene_devices(scene_id=scene_id, limit=500))
        if conflicts:
            raise HTTPException(400, detail={"reason": "gpio_conflict", "conflicts": conflicts})
    return row


@router.patch("/api/devices/{device_id}/attach")
async def attach_device(
    device_id: str, body: DeviceAttachBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    from .topology import validate_attach

    store = request.app.state.store
    dev = store.get_scene_device(device_id)
    if not dev:
        raise HTTPException(404, "not_found")
    scene_id = str(dev.get("scene_id") or "")
    hosts = {d["id"]: d for d in store.list_scene_devices(scene_id=scene_id, limit=500)} if scene_id else {}
    err = validate_attach(device=dev, host_id=body.host_id, hosts=hosts)
    if err:
        raise HTTPException(400, err)
    return store.attach_scene_device(device_id, body.host_id)


@router.post("/api/devices/save")
async def save_devices(body: DeviceSaveBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    """拓扑草稿整批落库：校验挂载与 GPIO 冲突。"""
    from .topology import MAX_DEVICES_PER_SCENE, find_gpio_conflicts, normalize_kind, validate_attach

    store = request.app.state.store
    scene_id = body.scene_id.strip()
    if not scene_id or not store.get_scene(scene_id):
        raise HTTPException(404, "not_found")
    for did in body.delete_ids:
        store.delete_scene_device(did.strip())
    draft_rows: list[dict] = []
    for item in body.devices:
        did = item.id.strip()
        if not did:
            continue
        kind = normalize_kind(item.kind)
        draft_rows.append(
            {
                "id": did,
                "kind": kind,
                "host_id": item.host_id,
                "config": item.config or {},
                "scene_id": scene_id,
                "space_id": item.space_id,
                "name": item.name,
                "protocol": item.protocol,
            }
        )
    if len(draft_rows) > MAX_DEVICES_PER_SCENE:
        raise HTTPException(400, "scene_device_limit")
    hosts = {d["id"]: d for d in draft_rows if normalize_kind(d["kind"]) in ("esp", "controller", "camera")}
    for d in draft_rows:
        err = validate_attach(device=d, host_id=str(d.get("host_id") or ""), hosts=hosts)
        if err:
            raise HTTPException(400, err)
    conflicts = find_gpio_conflicts(draft_rows)
    if conflicts:
        raise HTTPException(400, detail={"reason": "gpio_conflict", "conflicts": conflicts})
    saved = []
    for d in draft_rows:
        saved.append(
            store.upsert_scene_device(
                d["id"],
                scene_id=scene_id,
                space_id=str(d.get("space_id") or ""),
                name=str(d.get("name") or ""),
                kind=str(d.get("kind") or "custom"),
                protocol=str(d.get("protocol") or "mqtt"),
                host_id=str(d.get("host_id") or ""),
                config=d.get("config") if isinstance(d.get("config"), dict) else {},
            )
        )
    return {"ok": True, "items": saved, "updated_at": time.time()}


@router.post("/api/scenes/{scene_id}/esp")
async def add_scene_esp(
    scene_id: str, body: SceneEspBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    from .topology import MAX_DEVICES_PER_SCENE, PRESET_CLASSROOM_S3

    store = request.app.state.store
    sc = store.get_scene(scene_id)
    if not sc:
        raise HTTPException(404, "not_found")
    existing = store.list_scene_devices(scene_id=scene_id, limit=500)
    if len(existing) >= MAX_DEVICES_PER_SCENE:
        raise HTTPException(400, "scene_device_limit")
    space_id = (body.space_id or "").strip()
    if not space_id:
        bound = list(sc.get("space_ids") or [])
        space_id = bound[0] if bound else ""
    n = 1 + sum(1 for d in existing if d.get("kind") == "esp")
    esp_id = f"esp-{space_id or scene_id}-{n}" if space_id else f"esp-{scene_id}-{n}"
    # 避免碰撞
    while store.get_scene_device(esp_id):
        n += 1
        esp_id = f"esp-{space_id or scene_id}-{n}"
    return store.upsert_scene_device(
        esp_id,
        scene_id=scene_id,
        space_id=space_id,
        name=(body.name or "").strip() or f"ESP {n}",
        kind="esp",
        protocol="mqtt",
        host_id="",
        config={
            "preset": PRESET_CLASSROOM_S3["id"],
            "board": "esp32-s3",
            "pins": dict(PRESET_CLASSROOM_S3["pins"]),
        },
    )


@router.get("/api/devices/{device_id}/history")
async def device_history(
    device_id: str, request: Request, limit: int = 50, actor: Actor = Depends(require_staff)
) -> dict:
    if not request.app.state.store.get_scene_device(device_id):
        raise HTTPException(404, "not_found")
    return {"items": request.app.state.store.list_device_history(device_id, limit=limit)}


@router.delete("/api/devices/{device_id}")
async def delete_device(device_id: str, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    request.app.state.store.delete_scene_device(device_id)
    return {"ok": True}


@router.post("/api/devices/{device_id}/heartbeat")
async def device_heartbeat(
    device_id: str, body: DeviceHeartbeatBody, request: Request, actor: Actor = Depends(require_staff)
) -> dict:
    """HTTP 心跳入口（MQTT 路径见 bus classroom/+/device/+/state）。"""
    return request.app.state.store.touch_scene_device(
        device_id.strip(),
        status=body.status,
        online=body.online,
        scene_id=body.scene_id,
        space_id=body.space_id,
        name=body.name,
        kind=body.kind,
    )


class ExplainSpaceBody(BaseModel):
    space_id: str
    prompt: str = ""


@router.post("/api/ai/explain-space")
async def explain_space(body: ExplainSpaceBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    """对当前空间画面做一帧解释（不进开门热路径）。"""
    ai = request.app.state.ai
    if not ai or not ai.configured:
        raise HTTPException(503, "ai_not_configured")
    space = request.app.state.store.get_space(body.space_id)
    if not space or not space.get("camera"):
        raise HTTPException(404, "no_camera")
    from .go2rtc import grab_jpeg_frames
    from PIL import Image
    import io
    import time as _t

    frames = await grab_jpeg_frames(request.app.state.settings.go2rtc_url, space["camera"], count=1)
    if not frames:
        raise HTTPException(503, "frame_unavailable")
    tmp = request.app.state.settings.data_dir / "vlm_tmp" / f"space-{body.space_id}-{int(_t.time()*1000)}.jpg"
    tmp.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(frames[0][:, :, ::-1]).save(tmp, format="JPEG", quality=80)
    prompt = (body.prompt or "").strip() or (
        f"这是空间「{space.get('name') or body.space_id}」的当前画面。"
        "用一两句话说明有没有人、是否异常。不要建议开门或改布防。"
    )
    try:
        result = await ai.explain_image(request.app.state.http, tmp, prompt, session_id=actor.id)
    finally:
        try:
            tmp.unlink(missing_ok=True)
        except Exception:
            pass
    if result.get("status") == 429:
        raise HTTPException(429, "rate_limited")
    return result


@router.post("/api/ai/explain-crop")
async def explain_crop(body: ExplainBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    ai = request.app.state.ai
    if not ai or not ai.configured:
        raise HTTPException(503, "ai_not_configured")
    store = request.app.state.store
    path: Path | None = None
    if body.kind == "alert":
        alert = store.get_alert(body.record_id)
        if not alert:
            raise HTTPException(404, "not_found")
        if alert.get("frame_path"):
            path = Path(alert["frame_path"])
    else:
        rows = store.list_audit(limit=1)
        # match audit by id
        r = store._conn.execute("SELECT * FROM match_audit WHERE id=?", (body.record_id,)).fetchone()
        if not r:
            raise HTTPException(404, "not_found")
        detail = {}
        try:
            import json

            detail = json.loads(r["detail"] or "{}")
        except Exception:
            pass
        fp = detail.get("frame_path")
        if fp:
            path = Path(str(fp))
        # fallback: stranger 无帧时拒绝
    if not path or not path.is_file():
        raise HTTPException(404, "no_frame")
    result = await ai.explain_image(
        request.app.state.http,
        path,
        "这是门口抓到的一张脸。请判断是否正对镜头、光线/模糊是否可能导致比对失败。不要建议开门。",
        session_id=actor.id,
    )
    if result.get("status") == 429:
        raise HTTPException(429, "rate_limited")
    return result


@router.post("/api/ai/vlm")
async def vlm_alert(body: VlmBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    ai = request.app.state.ai
    if not ai or not ai.configured:
        raise HTTPException(503, "ai_not_configured")
    alert = request.app.state.store.get_alert(body.alert_id)
    if not alert:
        raise HTTPException(404, "not_found")
    path = Path(alert["frame_path"]) if alert.get("frame_path") else None
    if not path or not path.is_file():
        raise HTTPException(404, "no_frame")
    result = await ai.explain_image(
        request.app.state.http,
        path,
        f"这是告警「{alert.get('title')}」的画面。用一两句话说明可能发生了什么。不要建议开门或改布防。",
        session_id=actor.id,
    )
    if result.get("status") == 429:
        raise HTTPException(429, "rate_limited")
    return result


@router.post("/api/ai/transcribe")
async def transcribe(
    request: Request,
    file: UploadFile = File(...),
    actor: Actor = Depends(require_staff),
) -> dict:
    ai = request.app.state.ai
    if not ai or not ai.configured:
        raise HTTPException(503, "ai_not_configured")
    data = await file.read()
    if len(data) > 1_500_000:
        raise HTTPException(413, "audio_too_large")
    result = await ai.transcribe(request.app.state.http, data, session_id=actor.id)
    if result.get("status") == 429:
        raise HTTPException(429, "rate_limited")
    return result


@router.post("/api/ai/assist")
async def assist(body: AssistBody, request: Request, actor: Actor = Depends(require_staff)) -> dict:
    store = request.app.state.store
    # 助理上下文只用有界查询，禁止 dashboard 大扫 + 全空间遍历拼长文
    office = store.dashboard().get("office") or {}
    spaces = store.list_spaces()[:12]
    alerts = store.list_alerts(limit=8, acked=False)
    windows = store.next_policy_windows(limit=5)
    lines = [
        f"待处理告警 {office.get('open_alerts', 0)}",
        f"有人空间 {office.get('occupied_spaces', 0)}",
        f"布防空间 {office.get('armed_spaces', 0)}",
        "空间: " + ", ".join(f"{s['id']}(人≈{s['person_count']:.1f},armed={s['armed']})" for s in spaces),
        "告警: " + "; ".join(f"{a['kind']}:{a['title']}" for a in alerts[:5]),
        "窗口: " + "; ".join(f"{w['space_id']} {w['subject_id']}" for w in windows[:5]),
    ]
    context = "\n".join(lines)
    ai = request.app.state.ai
    if not ai:
        return {"ok": True, "text": context, "mode": "local", "actions": _suggest_actions(alerts)}
    result = await ai.assist(
        request.app.state.http, body.question, context, session_id=body.session_id or actor.id
    )
    if result.get("status") == 429:
        raise HTTPException(429, "rate_limited")
    result["actions"] = _suggest_actions(alerts)
    return result


def _suggest_actions(alerts: list[dict]) -> list[dict[str, str]]:
    actions = []
    for a in alerts[:5]:
        if a["kind"] == "stranger":
            actions.append({"label": "去录入", "path": "/people"})
        actions.append({"label": "打开记录", "path": "/audit"})
    return actions


@router.get("/api/match-strangers")
async def match_strangers(request: Request, limit: int = 30, actor: Actor = Depends(require_staff)) -> dict:
    """熟人/陌生人/看不清归纳自 match_audit。"""
    rows = request.app.state.store.list_audit(limit=min(200, max(1, limit)))
    items = []
    for r in rows:
        dec = r.get("decision")
        detail = r.get("detail") or {}
        if dec == "request" or (dec == "grant"):
            bucket = "known"
        elif dec == "deny" or detail.get("reason") in ("no_match", "unknown"):
            bucket = "stranger"
        elif dec == "skip":
            bucket = "unclear"
        else:
            bucket = "unclear"
        items.append({**r, "bucket": bucket})
    return {"items": items}
