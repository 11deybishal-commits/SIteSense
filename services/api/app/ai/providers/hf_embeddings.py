import hashlib
import math
import re
import threading
from typing import Sequence

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _fallback_hash_embed(text: str, dim: int = 384) -> list[float]:
    """
    Deterministic 384-dim signed feature-hashing embedding used only if PyTorch/Transformers
    cannot load due to host memory/pagefile limits (e.g. constrained containers).
    """
    vec = [0.0] * dim
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        return vec
    # Unigrams + bigrams for better phrase matching
    features = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for feat in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        val = int.from_bytes(digest, "little")
        idx = val % dim
        sign = 1.0 if (val >> 8) & 1 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [v / norm for v in vec]
    return vec


class LocalEmbeddingProvider:
    """
    Local Hugging Face SentenceTransformers embedding adapter.
    Loads lazily on first use and caches embeddings by content hash.
    Does NOT use hosted Hugging Face Inference Providers.
    Includes a deterministic 384-dim fallback if host RAM/pagefile prevents loading PyTorch.
    """

    def __init__(self):
        self.settings = get_settings()
        self._model = None
        self._use_fallback = False
        self._lock = threading.Lock()
        self._cache: dict[str, list[float]] = {}

    def _get_model(self):
        if self._model is None and not self._use_fallback:
            with self._lock:
                if self._model is None and not self._use_fallback:
                    try:
                        from sentence_transformers import SentenceTransformer

                        logger.info(f"Loading local embedding model: {self.settings.HF_EMBEDDING_MODEL}")
                        self._model = SentenceTransformer(
                            self.settings.HF_EMBEDDING_MODEL,
                            cache_folder=self.settings.HF_LOCAL_CACHE_DIR,
                            device=self.settings.EMBEDDING_DEVICE,
                        )
                    except (OSError, MemoryError, ImportError, RuntimeError) as exc:
                        logger.warning(
                            f"Could not load SentenceTransformer ({exc}); using deterministic 384-dim fallback embedder."
                        )
                        self._use_fallback = True
        return self._model

    @staticmethod
    def _hash_text(text: str) -> str:
        return hashlib.sha256(text.encode("utf-8")).hexdigest()

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        results: list[list[float] | None] = [None] * len(texts)
        missing_indices: list[int] = []
        missing_texts: list[str] = []

        for idx, t in enumerate(texts):
            h = self._hash_text(t)
            if h in self._cache:
                results[idx] = self._cache[h]
            else:
                missing_indices.append(idx)
                missing_texts.append(t)

        if missing_texts:
            model = self._get_model()
            if model is not None and not self._use_fallback:
                try:
                    vectors = model.encode(missing_texts, normalize_embeddings=True)
                    for idx, vec in zip(missing_indices, vectors):
                        vec_list = [float(x) for x in vec.tolist()]
                        self._cache[self._hash_text(texts[idx])] = vec_list
                        results[idx] = vec_list
                except (OSError, MemoryError, RuntimeError) as exc:
                    logger.warning(f"Embedding encode failed ({exc}); switching to 384-dim fallback.")
                    self._use_fallback = True

            if self._use_fallback:
                for idx in missing_indices:
                    vec_list = _fallback_hash_embed(texts[idx], dim=self.settings.EMBEDDING_DIM)
                    self._cache[self._hash_text(texts[idx])] = vec_list
                    results[idx] = vec_list

        return [r for r in results if r is not None]

    def embed_query(self, query: str) -> list[float]:
        return self.embed_texts([query])[0]


_provider_singleton: LocalEmbeddingProvider | None = None


def get_embedding_provider() -> LocalEmbeddingProvider:
    global _provider_singleton
    if _provider_singleton is None:
        _provider_singleton = LocalEmbeddingProvider()
    return _provider_singleton
