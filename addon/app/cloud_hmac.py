"""云端 /internal HMAC-B 签名（与 FireClassroom hmac_auth / lobn_office 一致）。"""

from __future__ import annotations

import hashlib
import hmac
import time
import uuid


def body_sha256(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


def sign(
    secret: str,
    timestamp: str,
    nonce: str,
    method: str,
    path: str,
    body: bytes,
) -> str:
    payload = f"{timestamp}\n{nonce}\n{method.upper()}\n{path}\n{body_sha256(body)}"
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def make_headers(
    secret: str,
    method: str,
    path: str,
    body: bytes = b"",
    *,
    store_id: int | None = 1,
) -> dict[str, str]:
    ts = str(int(time.time()))
    nonce = str(uuid.uuid4())
    headers = {
        "X-Lobn-Timestamp": ts,
        "X-Lobn-Nonce": nonce,
        "X-Lobn-Signature": sign(secret, ts, nonce, method, path, body),
    }
    if store_id is not None:
        headers["X-Lobn-Store-Id"] = str(int(store_id))
    return headers
