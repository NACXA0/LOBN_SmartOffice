from __future__ import annotations

import logging
import os
from abc import ABC, abstractmethod
from pathlib import Path

import numpy as np

_LOGGER = logging.getLogger(__name__)


class Embedder(ABC):
    model_version: str
    ready: bool = False
    backend: str = "mock"
    load_error: str = ""

    @abstractmethod
    def embed(self, image_bgr: np.ndarray) -> tuple[np.ndarray | None, dict]:
        """返回 (L2 归一化向量, 元数据)。失败时向量为 None。"""


class MockEmbedder(Embedder):
    """开发/单测：用图像均值哈希成固定维向量；可注入质量元数据。"""

    def __init__(self, model_version: str = "mock-v1", dim: int = 128, *, ready: bool = True) -> None:
        self.model_version = model_version
        self.dim = dim
        self.ready = ready
        self.backend = "mock"
        self.load_error = "" if ready else "mock_not_ready"
        self._force_meta: dict | None = None

    def force_meta(self, meta: dict | None) -> None:
        self._force_meta = meta

    def embed(self, image_bgr: np.ndarray) -> tuple[np.ndarray | None, dict]:
        if not self.ready:
            return None, {"ok": False, "reason": "model_not_loaded"}
        img = np.asarray(image_bgr)
        if img.ndim < 2:
            return None, {"ok": False, "reason": "bad_image"}
        h, w = img.shape[:2]
        meta = {
            "ok": True,
            "det_score": 0.99,
            "box_w": float(w),
            "box_h": float(h),
            "landmarks": 5,
            "blur": 0.05,
            "yaw": 0.0,
            "is_gray": bool(
                img.ndim == 2
                or (img.ndim == 3 and abs(float(img[..., 0].mean() - img[..., 2].mean())) < 1.0)
            ),
        }
        if self._force_meta:
            meta.update(self._force_meta)
        if not meta.get("ok", True):
            return None, meta
        rng = np.random.default_rng(int(img.mean() * 1000) % (2**32))
        seed_extra = int(img.std() * 1000) % 997
        rng2 = np.random.default_rng(seed_extra + 1)
        vec = rng.standard_normal(self.dim).astype(np.float32) + 0.01 * rng2.standard_normal(self.dim).astype(
            np.float32
        )
        key = meta.get("identity_key")
        if key is not None:
            rng3 = np.random.default_rng(abs(hash(str(key))) % (2**32))
            vec = rng3.standard_normal(self.dim).astype(np.float32)
        n = float(np.linalg.norm(vec) + 1e-9)
        vec = vec / n
        return vec, meta


class OnnxEmbedder(Embedder):
    """可选 ONNX 人脸嵌入。模型路径：SMARTCENTER_ONNX_PATH 或 /data/models/face_embed.onnx。"""

    def __init__(self, model_version: str, model_path: Path) -> None:
        self.model_version = model_version
        self.backend = "onnx"
        self.ready = False
        self.load_error = ""
        self._session = None
        self._input_name = ""
        self.dim = 512
        try:
            import onnxruntime as ort  # type: ignore

            opts = ort.SessionOptions()
            opts.inter_op_num_threads = 1
            opts.intra_op_num_threads = 1
            self._session = ort.InferenceSession(
                str(model_path),
                sess_options=opts,
                providers=["CPUExecutionProvider"],
            )
            inp = self._session.get_inputs()[0]
            self._input_name = inp.name
            shape = list(inp.shape or [])
            if len(shape) >= 1 and isinstance(shape[-1], int) and shape[-1] > 0:
                # NCHW → last may be W; prefer output dim
                pass
            outs = self._session.get_outputs()
            if outs:
                oshape = list(outs[0].shape or [])
                for d in reversed(oshape):
                    if isinstance(d, int) and d > 8:
                        self.dim = d
                        break
            self.ready = True
            _LOGGER.info("onnx embedder ready path=%s dim=%s", model_path, self.dim)
        except Exception as e:
            self.load_error = f"{type(e).__name__}: {e}"
            _LOGGER.warning("onnx embedder load failed: %s", self.load_error)

    def embed(self, image_bgr: np.ndarray) -> tuple[np.ndarray | None, dict]:
        if not self.ready or self._session is None:
            return None, {"ok": False, "reason": "model_not_loaded", "detail": self.load_error}
        try:
            import cv2  # type: ignore

            img = np.asarray(image_bgr)
            if img.ndim < 2:
                return None, {"ok": False, "reason": "bad_image"}
            h, w = img.shape[:2]
            rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB) if img.ndim == 3 else img
            face = cv2.resize(rgb, (112, 112), interpolation=cv2.INTER_LINEAR)
            x = face.astype(np.float32)
            x = (x - 127.5) / 128.0
            x = np.transpose(x, (2, 0, 1))[None, ...]  # 1x3x112x112
            out = self._session.run(None, {self._input_name: x})[0]
            vec = np.asarray(out, dtype=np.float32).reshape(-1)
            n = float(np.linalg.norm(vec) + 1e-9)
            vec = vec / n
            return vec, {
                "ok": True,
                "det_score": 0.9,
                "box_w": float(w),
                "box_h": float(h),
                "landmarks": 0,
                "blur": 0.0,
                "yaw": 0.0,
                "is_gray": False,
                "backend": "onnx",
            }
        except Exception as e:
            return None, {"ok": False, "reason": "embed_failed", "detail": str(e)}


def cosine(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-9))


def _resolve_onnx_path() -> Path | None:
    env = (os.environ.get("SMARTCENTER_ONNX_PATH") or "").strip()
    candidates = []
    if env:
        candidates.append(Path(env))
    data = Path(os.environ.get("SMARTCENTER_DATA", "/data"))
    candidates.extend(
        [
            data / "models" / "face_embed.onnx",
            data / "models" / "w600k_r50.onnx",
            Path("/models/face_embed.onnx"),
        ]
    )
    for p in candidates:
        try:
            if p.is_file():
                return p
        except OSError:
            continue
    return None


def build_embedder(kind: str, model_version: str) -> Embedder:
    k = (kind or "mock").strip().lower()
    if k == "onnx":
        path = _resolve_onnx_path()
        if path is None:
            emb = MockEmbedder(model_version=model_version or "onnx-missing", ready=False)
            emb.backend = "onnx"
            emb.load_error = "onnx_model_missing:/data/models/face_embed.onnx"
            _LOGGER.warning("embedder=onnx but model file missing; ready=false")
            return emb
        return OnnxEmbedder(model_version=model_version or "onnx-v1", model_path=path)
    return MockEmbedder(model_version=model_version or "mock-v1", ready=True)
