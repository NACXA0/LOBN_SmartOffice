from __future__ import annotations

import time
from collections import defaultdict
from typing import Callable

from fastapi import HTTPException, Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response


class SlidingWindowLimiter:
    """按 actor/IP 滑动窗口限流；避免写接口被刷。"""

    def __init__(self, *, limit: int = 120, window_sec: float = 60.0) -> None:
        self.limit = max(1, limit)
        self.window_sec = max(1.0, window_sec)
        self._hits: dict[str, list[float]] = defaultdict(list)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_sec
        buf = self._hits[key]
        # 就地裁剪，禁止无限增长
        i = 0
        while i < len(buf) and buf[i] < cutoff:
            i += 1
        if i:
            del buf[:i]
        if len(buf) >= self.limit:
            return False
        buf.append(now)
        # 防字典膨胀：偶发清理空键
        if len(self._hits) > 5000:
            dead = [k for k, v in self._hits.items() if not v or v[-1] < cutoff]
            for k in dead[:2000]:
                self._hits.pop(k, None)
        return True


class HttpThrottleMiddleware(BaseHTTPMiddleware):
    """对 POST/PUT/PATCH/DELETE 限流；GET 较宽。鉴权头缺失时用客户端 IP。"""

    def __init__(self, app, *, write_per_min: int = 90, read_per_min: int = 300) -> None:
        super().__init__(app)
        self._write = SlidingWindowLimiter(limit=write_per_min, window_sec=60.0)
        self._read = SlidingWindowLimiter(limit=read_per_min, window_sec=60.0)

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        path = request.url.path or ""
        if path.startswith("/healthz") or path.startswith("/assets/") or path.endswith((".js", ".css", ".map", ".svg", ".png", ".jpg")):
            return await call_next(request)
        actor = (
            request.headers.get("X-Remote-User-Id")
            or request.headers.get("X-Hass-User-ID")
            or request.headers.get("X-Lobn-User-Id")
            or (request.client.host if request.client else "anon")
        )
        method = request.method.upper()
        key = f"{method}:{actor}"
        ok = self._write.allow(key) if method in ("POST", "PUT", "PATCH", "DELETE") else self._read.allow(key)
        if not ok:
            raise HTTPException(429, "rate_limited")
        return await call_next(request)
