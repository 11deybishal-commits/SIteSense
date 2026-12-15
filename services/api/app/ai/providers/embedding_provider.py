import hashlib
import math
import re
from typing import Sequence

from app.ai.providers.gemini_provider import (
    GeminiConfigurationError,
    GeminiProvider,
    GeminiRateLimitError,
    GeminiRequestError,
)
from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _fallback_hash_embed(text: str, dim: int = 384) -> list[float]:
    """
    Deterministic 384-dim signed feature-hashing embedding used when GEMINI_API_KEY
    is unset, EMBEDDING_BACKEND=local, or Gemini embedding requests are temporarily unavailable.
    """
    vec = [0.0] * dim
    tokens = _TOKEN_RE.findall(text.lower())
    if not tokens:
        return vec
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


class GeminiEmbeddingProvider:
    """
    Gemini embedding adapter (`gemini-embedding-001`, Matryoshka output_dimensionality=384)
    with in-memory SHA-256 cache and deterministic 384-dim fallback when no API key is present
    or the API is unreachable / rate-limited.
    """

    def __init__(self):
        self.settings = get_settings()
        self._gemini = GeminiProvider()
        self._cache: dict[str, list[float]] = {}

    @staticmethod
    def _hash_text(text: str, task_type: str) -> str:
        return hashlib.sha256(f"{task_type}:{text}".encode("utf-8")).hexdigest()

    def _embed_with_backend(self, texts: Sequence[str], *, task_type: str) -> list[list[float]]:
        if not texts:
            return []

        results: list[list[float] | None] = [None] * len(texts)
        missing_indices: list[int] = []
        missing_texts: list[str] = []

        for idx, t in enumerate(texts):
            h = self._hash_text(t, task_type)
            if h in self._cache:
                results[idx] = self._cache[h]
            else:
                missing_indices.append(idx)
                missing_texts.append(t)

        if missing_texts:
            use_gemini = (
                self.settings.EMBEDDING_BACKEND.lower() == "gemini"
                and bool(self.settings.GEMINI_API_KEY)
            )
            if use_gemini:
                try:
                    vectors = self._gemini.embed_texts(
                        missing_texts,
                        task_type=task_type,
                        output_dimensionality=self.settings.EMBEDDING_DIM,
                    )
                    if len(vectors) == len(missing_texts):
                        for idx, vec in zip(missing_indices, vectors):
                            self._cache[self._hash_text(texts[idx], task_type)] = vec
                            results[idx] = vec
                    else:
                        logger.warning(
                            f"Gemini returned {len(vectors)} embeddings for {len(missing_texts)} texts; using fallback."
                        )
                except (GeminiConfigurationError, GeminiRateLimitError, GeminiRequestError, Exception) as exc:
                    logger.warning(
                        f"Gemini embedding call failed ({exc}); using deterministic {self.settings.EMBEDDING_DIM}-dim fallback."
                    )

            for idx in missing_indices:
                if results[idx] is None:
                    vec = _fallback_hash_embed(texts[idx], dim=self.settings.EMBEDDING_DIM)
                    self._cache[self._hash_text(texts[idx], task_type)] = vec
                    results[idx] = vec

        return [r for r in results if r is not None]

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        return self._embed_with_backend(texts, task_type="RETRIEVAL_DOCUMENT")

    def embed_query(self, query: str) -> list[float]:
        return self._embed_with_backend([query], task_type="RETRIEVAL_QUERY")[0]


_provider_singleton: GeminiEmbeddingProvider | None = None


def get_embedding_provider() -> GeminiEmbeddingProvider:
    global _provider_singleton
    if _provider_singleton is None:
        _provider_singleton = GeminiEmbeddingProvider()
    return _provider_singleton
