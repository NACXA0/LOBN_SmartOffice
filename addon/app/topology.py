"""教室拓扑：两级挂载（ESP/摄像头 → I/O 或分析通道）、点参数与滚动历史。"""

from __future__ import annotations

import math
import time
from typing import Any

KIND_ESP = "esp"
KIND_CAMERA = "camera"
KIND_PANEL = "panel"
KIND_CLIMATE = "climate"
KIND_SENSOR = "sensor"
KIND_DOOR = "door"
KIND_RELAY = "relay"
KIND_CONTACT = "contact"
KIND_PIR = "pir"
KIND_RFID = "rfid"
KIND_BUTTON = "button"
KIND_CHANNEL = "channel"
KIND_CONTROLLER = "controller"  # 兼容旧门控主机，视作 esp
KIND_CUSTOM = "custom"

DEVICE_KINDS = frozenset(
    {
        KIND_ESP,
        KIND_CAMERA,
        KIND_PANEL,
        KIND_CLIMATE,
        KIND_SENSOR,
        KIND_DOOR,
        KIND_RELAY,
        KIND_CONTACT,
        KIND_PIR,
        KIND_RFID,
        KIND_BUTTON,
        KIND_CHANNEL,
        KIND_CONTROLLER,
        KIND_CUSTOM,
    }
)

# 可挂到 ESP 的二级 I/O
IO_KINDS = frozenset(
    {
        KIND_CLIMATE,
        KIND_SENSOR,
        KIND_DOOR,
        KIND_RELAY,
        KIND_CONTACT,
        KIND_PIR,
        KIND_RFID,
        KIND_BUTTON,
        KIND_CUSTOM,
    }
)

HOST_KINDS = frozenset({KIND_ESP, KIND_CONTROLLER})
CAMERA_HOST_KINDS = frozenset({KIND_CAMERA})
# 分析通道只能挂摄像头
CHANNEL_KINDS = frozenset({KIND_CHANNEL})

MAX_DEVICES_PER_SCENE = 64
HISTORY_MAX_ROWS = 200
HISTORY_MAX_AGE_SEC = 24 * 3600.0

PRESET_CLASSROOM_S3 = {
    "id": "classroom_s3",
    "label": "教室 S3",
    "pins": {"relay": "GPIO4", "contact": "GPIO5", "dht": "GPIO6"},
}

DEFAULT_POINT = {
    "report_sec": 30,
    "deadband": 1.0,
    "high": None,
    "low": None,
    "hysteresis": 1.0,
    "on_delay_sec": 0,
    "off_delay_sec": 0,
    "history_max": HISTORY_MAX_ROWS,
    "history_hours": 24,
    "display_decimals": 0,
}

ANALYTIC_CHANNELS = (
    ("preview", "画面"),
    ("face", "人脸"),
    ("presence", "在场"),
    ("dwell", "滞留"),
    ("leftover", "遗留"),
)


def normalize_kind(kind: str) -> str:
    k = (kind or "").strip().lower() or KIND_CUSTOM
    if k == "controller":
        return KIND_ESP
    if k == "sensor":
        return KIND_CLIMATE
    return k if k in DEVICE_KINDS else KIND_CUSTOM


def is_host_kind(kind: str) -> bool:
    return normalize_kind(kind) in HOST_KINDS


def is_camera_kind(kind: str) -> bool:
    return normalize_kind(kind) == KIND_CAMERA


def is_io_kind(kind: str) -> bool:
    return normalize_kind(kind) in IO_KINDS


def is_channel_kind(kind: str) -> bool:
    return normalize_kind(kind) == KIND_CHANNEL


def default_point_for_kind(kind: str) -> dict[str, Any]:
    k = normalize_kind(kind)
    p = dict(DEFAULT_POINT)
    if k in (KIND_CLIMATE, KIND_SENSOR):
        p["report_sec"] = 30
        p["display_decimals"] = 0
        p["deadband"] = 1.0
    elif k in (KIND_CONTACT, KIND_PIR, KIND_BUTTON, KIND_RELAY, KIND_DOOR):
        p["report_sec"] = 1
        p["on_delay_sec"] = 0
        p["off_delay_sec"] = 0
    elif k == KIND_RFID:
        p["report_sec"] = 1
    elif k == KIND_CHANNEL:
        p["report_sec"] = 5
        p["history_max"] = 40
    return p


def merge_config(raw: dict[str, Any] | None, *, kind: str = "") -> dict[str, Any]:
    cfg = dict(raw or {}) if isinstance(raw, dict) else {}
    pins = cfg.get("pins") if isinstance(cfg.get("pins"), dict) else {}
    point = dict(default_point_for_kind(kind))
    if isinstance(cfg.get("point"), dict):
        point.update({k: v for k, v in cfg["point"].items() if k in point or k in DEFAULT_POINT})
    # 类型下限
    k = normalize_kind(kind)
    if k in (KIND_CLIMATE, KIND_SENSOR):
        point["report_sec"] = max(30, int(point.get("report_sec") or 30))
    else:
        point["report_sec"] = max(1, int(point.get("report_sec") or 1))
    point["on_delay_sec"] = max(0, min(30, int(point.get("on_delay_sec") or 0)))
    point["off_delay_sec"] = max(0, min(30, int(point.get("off_delay_sec") or 0)))
    point["history_max"] = max(10, min(HISTORY_MAX_ROWS, int(point.get("history_max") or HISTORY_MAX_ROWS)))
    return {
        "pins": pins,
        "board": str(cfg.get("board") or "esp32-s3"),
        "preset": str(cfg.get("preset") or ""),
        "links": list(cfg.get("links") or []) if isinstance(cfg.get("links"), list) else [],
        "point": point,
        "channel": str(cfg.get("channel") or ""),
        "camera": str(cfg.get("camera") or ""),
    }


def pin_map(config: dict[str, Any], kind: str) -> dict[str, str]:
    pins = (config or {}).get("pins") or {}
    if not isinstance(pins, dict):
        return {}
    k = normalize_kind(kind)
    out: dict[str, str] = {}
    if k in (KIND_CLIMATE, KIND_SENSOR):
        v = str(pins.get("dht") or pins.get("gpio") or "").strip()
        if v:
            out["dht"] = v
    elif k in (KIND_RELAY, KIND_DOOR):
        v = str(pins.get("relay") or pins.get("gpio") or "").strip()
        if v:
            out["relay"] = v
    elif k == KIND_CONTACT:
        v = str(pins.get("contact") or pins.get("gpio") or "").strip()
        if v:
            out["contact"] = v
    elif k in (KIND_PIR, KIND_BUTTON):
        v = str(pins.get("gpio") or "").strip()
        if v:
            out["gpio"] = v
    return out


def parse_numeric(val: Any) -> float | None:
    if val is None:
        return None
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        if isinstance(val, float) and (math.isnan(val) or math.isinf(val)):
            return None
        return float(val)
    s = str(val).strip().lower()
    if s in ("", "nan", "none", "null", "unavailable", "unknown"):
        return None
    try:
        f = float(s)
        if math.isnan(f) or math.isinf(f):
            return None
        return f
    except Exception:
        return None


def quality_for_value(
    val: Any,
    *,
    last_seen_at: float | None,
    report_sec: int,
    now: float | None = None,
) -> str:
    """good | stale | bad"""
    now = now if now is not None else time.time()
    if isinstance(val, str) and val.strip().lower() in ("nan", "unavailable", "unknown"):
        return "bad"
    if isinstance(val, float) and math.isnan(val):
        return "bad"
    stale_after = max(120.0, float(report_sec) * 3.0)
    if last_seen_at is None or (now - float(last_seen_at)) > stale_after:
        return "stale"
    if val is None and last_seen_at is not None:
        return "bad"
    return "good"


def should_record_history(
    *,
    quality: str,
    value: Any,
    prev_value: Any,
    deadband: float,
    report_sec: int,
    last_hist_at: float | None,
    now: float | None = None,
) -> bool:
    if quality != "good":
        return False
    now = now if now is not None else time.time()
    if last_hist_at is None:
        return True
    if (now - float(last_hist_at)) >= max(1.0, float(report_sec)):
        return True
    a = parse_numeric(value)
    b = parse_numeric(prev_value)
    if a is None or b is None:
        return str(value) != str(prev_value)
    return abs(a - b) >= max(0.0, float(deadband))


def validate_attach(
    *,
    device: dict[str, Any],
    host_id: str,
    hosts: dict[str, dict[str, Any]],
) -> str | None:
    """返回错误码或 None。"""
    kind = normalize_kind(str(device.get("kind") or ""))
    hid = (host_id or "").strip()
    if is_host_kind(kind) or is_camera_kind(kind) or kind == KIND_PANEL:
        if hid:
            return "host_cannot_nest"
        return None
    if is_channel_kind(kind):
        if not hid:
            return None  # 允许未接线
        host = hosts.get(hid)
        if not host:
            return "host_not_found"
        if not is_camera_kind(str(host.get("kind") or "")):
            return "channel_requires_camera"
        return None
    if is_io_kind(kind):
        if not hid:
            return None
        host = hosts.get(hid)
        if not host:
            return "host_not_found"
        hk = normalize_kind(str(host.get("kind") or ""))
        if hk not in HOST_KINDS:
            return "io_requires_esp"
        return None
    if hid:
        return "host_cannot_nest"
    return None


def find_gpio_conflicts(devices: list[dict[str, Any]]) -> list[dict[str, str]]:
    """同 ESP 下 GPIO 冲突。"""
    by_host: dict[str, dict[str, str]] = {}
    conflicts: list[dict[str, str]] = []
    for d in devices:
        kind = normalize_kind(str(d.get("kind") or ""))
        if not is_io_kind(kind) or kind == KIND_RFID:
            continue
        host = str(d.get("host_id") or "").strip()
        if not host:
            continue
        cfg = d.get("config") if isinstance(d.get("config"), dict) else {}
        for _role, gpio in pin_map(cfg, kind).items():
            g = gpio.upper().replace(" ", "")
            if not g:
                continue
            bucket = by_host.setdefault(host, {})
            if g in bucket and bucket[g] != d["id"]:
                conflicts.append(
                    {"host_id": host, "gpio": g, "a": bucket[g], "b": str(d["id"])}
                )
            else:
                bucket[g] = str(d["id"])
    return conflicts


def camera_channel_id(camera_device_id: str, channel: str) -> str:
    return f"{camera_device_id}__{channel}"


def ensure_camera_channels_spec(camera_device: dict[str, Any]) -> list[dict[str, Any]]:
    """返回应存在的分析通道规格（不写库）。"""
    cam_id = str(camera_device.get("id") or "")
    scene_id = str(camera_device.get("scene_id") or "")
    space_id = str(camera_device.get("space_id") or "")
    cam_name = str(camera_device.get("name") or cam_id)
    camera = ""
    cfg = camera_device.get("config") if isinstance(camera_device.get("config"), dict) else {}
    camera = str(cfg.get("camera") or "")
    if not camera and cam_id.startswith("cam-"):
        camera = cam_id[4:]
    out = []
    for ch, label in ANALYTIC_CHANNELS:
        out.append(
            {
                "id": camera_channel_id(cam_id, ch),
                "scene_id": scene_id,
                "space_id": space_id,
                "name": f"{cam_name} · {label}",
                "kind": KIND_CHANNEL,
                "protocol": "mqtt",
                "host_id": cam_id,
                "config": merge_config(
                    {"channel": ch, "camera": camera, "point": default_point_for_kind(KIND_CHANNEL)},
                    kind=KIND_CHANNEL,
                ),
            }
        )
    return out


class PointRuntime:
    """内存防抖与回差：边沿不落库；单调钟计时。"""

    def __init__(self) -> None:
        self._stable: dict[str, Any] = {}
        self._pending: dict[str, tuple[Any, float]] = {}
        self._alarm: dict[str, str] = {}  # device_id -> high|low|""
        self._mono = time.monotonic

    def debounce_binary(
        self,
        device_id: str,
        raw: Any,
        *,
        on_delay_sec: float,
        off_delay_sec: float,
    ) -> Any:
        """返回稳定开关态；延时内保持旧值。"""
        now = self._mono()
        cur = self._stable.get(device_id)
        if cur is None:
            self._stable[device_id] = raw
            self._pending.pop(device_id, None)
            return raw
        if raw == cur:
            self._pending.pop(device_id, None)
            return cur
        delay = float(on_delay_sec if _truthy_on(raw) else off_delay_sec)
        if delay <= 0:
            self._stable[device_id] = raw
            self._pending.pop(device_id, None)
            return raw
        pend = self._pending.get(device_id)
        if pend is None or pend[0] != raw:
            self._pending[device_id] = (raw, now)
            return cur
        if now - pend[1] >= delay:
            self._stable[device_id] = raw
            self._pending.pop(device_id, None)
            return raw
        return cur

    def evaluate_analog_limits(
        self,
        device_id: str,
        value: float | None,
        *,
        quality: str,
        high: float | None,
        low: float | None,
        hysteresis: float,
    ) -> str | None:
        """返回 'high' / 'low' / None(恢复)。坏值/旧值不参与比较，已锁存告警保持。"""
        if quality != "good" or value is None:
            return self._alarm.get(device_id) or None
        hyst = max(0.0, float(hysteresis or 0))
        state = self._alarm.get(device_id) or ""
        if high is not None:
            hi = float(high)
            if state == "high":
                if value <= hi - hyst:
                    self._alarm[device_id] = ""
                    return None
                return "high"
            if value > hi:
                self._alarm[device_id] = "high"
                return "high"
        if low is not None:
            lo = float(low)
            if state == "low":
                if value >= lo + hyst:
                    self._alarm[device_id] = ""
                    return None
                return "low"
            if value < lo:
                self._alarm[device_id] = "low"
                return "low"
        if state and high is None and low is None:
            self._alarm[device_id] = ""
            return None
        return state or None


def _truthy_on(raw: Any) -> bool:
    if isinstance(raw, bool):
        return raw
    s = str(raw).strip().lower()
    return s in ("1", "on", "open", "pressed", "occupied", "有人", "开", "按下", "动作中")


# 进程级单例，供 touch / MQTT 共用
POINT_RUNTIME = PointRuntime()
