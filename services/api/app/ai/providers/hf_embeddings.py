import hashlib
import threading
from typing import Sequence

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


class LocalEmbeddingProvider:
    """
    Local Hugging Face SentenceTransformers embedding adapter.
    Loads lazily on first use and caches embeddings by content hash.
    Does NOT use hosted Hugging Face Inference Providers.
    """

    def __init__(self):
        self.settings = get_settings()
        self._model = None
        self._lock = threading.Lock()
        self._cache: dict[str, list[float]] = {}

    def _get_model(self):
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from sentence_transformers import SentenceTransformer

                    logger.info(f"Loading local embedding model: {self.settings.HF_EMBEDDING_MODEL}")
                    self._model = SentenceTransformer(
                        self.settings.HF_EMBEDDING_MODEL,
                        cache_folder=self.settings.HF_LOCAL_CACHE_DIR,
                        device=self.settings.EMBEDDING_DEVICE,
                    )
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
            vectors = model.encode(missing_texts, normalize_embeddings=True)
            for idx, vec in zip(missing_indices, vectors):
                vec_list = [float(x) for x in vec.tolist()]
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
