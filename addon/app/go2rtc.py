from __future__ import annotations

import logging

import httpx
import numpy as np
from PIL import Image
import io

_LOGGER = logging.getLogger(__name__)


def _frigate_snapshot_url(go2rtc_url: str, stream: str) -> str | None:
    """同主机 Frigate /api/<cam>/latest.jpg（go2rtc frame.jpeg 在部分 HAOS 部署不可用）。"""
    base = go2rtc_url.rstrip("/")
    if ":1984" not in base:
        return None
    return f"{base.replace(':1984', ':5000')}/api/{stream}/latest.jpg"


async def grab_jpeg_frames(go2rtc_url: str, stream: str, count: int = 3) -> list[np.ndarray]:
    """取 JPEG 快照：优先 Frigate latest.jpg，其次 go2rtc frame.jpeg。"""
    base = go2rtc_url.rstrip("/")
    out: list[np.ndarray] = []
    frigate = _frigate_snapshot_url(go2rtc_url, stream)
    async with httpx.AsyncClient(timeout=5.0) as client:
        for _ in range(count):
            try:
                r = None
                if frigate:
                    r = await client.get(frigate)
                    if r.status_code != 200:
                        _LOGGER.warning("frigate snapshot status=%s", r.status_code)
                        r = None
                if r is None:
                    r = await client.get(f"{base}/api/frame.jpeg", params={"src": stream})
                    if r.status_code != 200:
                        _LOGGER.warning("go2rtc frame status=%s", r.status_code)
                        break
                img = Image.open(io.BytesIO(r.content)).convert("RGB")
                out.append(np.asarray(img)[:, :, ::-1].copy())
            except Exception:
                _LOGGER.exception("frame grab failed")
                break
    return out
