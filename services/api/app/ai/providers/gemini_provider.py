import hashlib
import json
import math
import random
import re
import threading
import time
from datetime import date
from typing import Any

import httpx
from google import genai
from google.genai import types
from google.genai.errors import APIError, ClientError, ServerError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.models import DailyUsageCounter, ModelResponseCache

logger = get_logger(__name__)

_CODE_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", re.IGNORECASE)

_AUDIO_EXT_MIME = {
    ".wav": "audio/wav",
    ".mp3": "audio/mp3",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".webm": "audio/webm",
}


class GeminiConfigurationError(Exception):
    pass


class GeminiRateLimitError(Exception):
    def __init__(self, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.retry_after = retry_after


class GeminiRequestError(Exception):
    pass


_concurrency_semaphore: threading.Semaphore | None = None
_sem_lock = threading.Lock()


def _get_semaphore() -> threading.Semaphore:
    global _concurrency_semaphore
    with _sem_lock:
        if _concurrency_semaphore is None:
            settings = get_settings()
            _concurrency_semaphore = threading.Semaphore(max(1, settings.GEMINI_MAX_CONCURRENT_REQUESTS))
        return _concurrency_semaphore


def _build_cache_key(content_hash: str, prompt_version: str, model_id: str) -> str:
    raw = f"{content_hash}:{prompt_version}:{model_id}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _parse_json_text(raw_text: str | None) -> dict[str, Any]:
    text = (raw_text or "{}").strip()
    if text.startswith("```"):
        text = _CODE_FENCE_RE.sub("", text).strip()
    if not text:
        return {}
    return json.loads(text)


def _extract_total_tokens(resp: Any) -> int:
    usage = getattr(resp, "usage_metadata", None)
    if usage is None:
        return 0
    total = getattr(usage, "total_token_count", None)
    if total is not None:
        return int(total)
    prompt = int(getattr(usage, "prompt_token_count", 0) or 0)
    cand = int(getattr(usage, "candidates_token_count", 0) or 0)
    return prompt + cand


def _detect_image_mime(data: bytes) -> str:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/jpeg"


def _detect_audio_mime(data: bytes, filename: str = "audio.wav") -> str:
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav"
    if data.startswith(b"ID3") or data[:2] in (b"\xff\xfb", b"\xff\xf3", b"\xff\xf2"):
        return "audio/mp3"
    if data[:4] == b"fLaC":
        return "audio/flac"
    if data[:4] == b"OggS":
        return "audio/ogg"
    if data[4:8] == b"ftyp":
        return "audio/mp4"
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ".wav"
    return _AUDIO_EXT_MIME.get(ext, "audio/wav")


def _l2_normalize(vec: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 0.0:
        return vec
    return [v / norm for v in vec]


def _extract_retry_after(exc: APIError) -> float | None:
    resp = getattr(exc, "response", None)
    if resp is None:
        return None
    headers = getattr(resp, "headers", None)
    if not headers:
        return None
    ra = headers.get("retry-after") or headers.get("Retry-After")
    if not ra:
        return None
    try:
        return float(ra)
    except ValueError:
        return None


class GeminiProvider:
    """Provider adapter for Google Gemini text, vision, audio transcription, and embeddings."""

    def __init__(self, api_key: str | None = None):
        settings = get_settings()
        self.settings = settings
        self.api_key = api_key if api_key is not None else settings.GEMINI_API_KEY
        self._client: genai.Client | None = None

    @property
    def client(self) -> genai.Client:
        if not self.api_key:
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured. Set GEMINI_API_KEY in backend environment variables."
            )
        if self._client is None:
            timeout_ms = max(1000, int(self.settings.GEMINI_TIMEOUT_SECONDS * 1000))
            self._client = genai.Client(
                api_key=self.api_key,
                http_options=types.HttpOptions(timeout=timeout_ms),
            )
        return self._client

    def _check_and_increment_budget(
        self,
        db: Session | None,
        model_id: str,
        project_id: str | None,
        tokens: int = 0,
    ) -> None:
        if db is None:
            return
        today = date.today()
        total_today = (
            db.query(DailyUsageCounter)
            .filter(DailyUsageCounter.usage_date == today)
            .all()
        )
        total_requests = sum(r.request_count for r in total_today)
        if total_requests >= self.settings.GEMINI_DAILY_REQUEST_BUDGET:
            raise GeminiRateLimitError(
                f"Daily Gemini request budget ({self.settings.GEMINI_DAILY_REQUEST_BUDGET}) reached.",
                retry_after=3600.0,
            )

        counter = (
            db.query(DailyUsageCounter)
            .filter(
                DailyUsageCounter.usage_date == today,
                DailyUsageCounter.model_id == model_id,
                DailyUsageCounter.project_id == project_id,
            )
            .first()
        )
        if counter is None:
            counter = DailyUsageCounter(
                usage_date=today,
                model_id=model_id,
                project_id=project_id,
                request_count=1,
                token_count=tokens,
            )
            db.add(counter)
        else:
            counter.request_count += 1
            counter.token_count += tokens
        db.commit()

    def _add_tokens_to_budget(
        self,
        db: Session | None,
        model_id: str,
        project_id: str | None,
        tokens: int,
    ) -> None:
        if db is None or tokens <= 0:
            return
        today = date.today()
        counter = (
            db.query(DailyUsageCounter)
            .filter(
                DailyUsageCounter.usage_date == today,
                DailyUsageCounter.model_id == model_id,
                DailyUsageCounter.project_id == project_id,
            )
            .first()
        )
        if counter is not None:
            counter.token_count += tokens
            db.commit()

    def _get_cached(self, db: Session | None, cache_key: str) -> dict[str, Any] | None:
        if db is None:
            return None
        row = db.query(ModelResponseCache).filter(ModelResponseCache.cache_key == cache_key).first()
        return row.response_json if row else None

    def _save_cache(
        self,
        db: Session | None,
        cache_key: str,
        model_id: str,
        prompt_version: str,
        payload: dict[str, Any],
    ) -> None:
        if db is None:
            return
        existing = db.query(ModelResponseCache).filter(ModelResponseCache.cache_key == cache_key).first()
        if existing:
            existing.response_json = payload
        else:
            db.add(
                ModelResponseCache(
                    cache_key=cache_key,
                    model_id=model_id,
                    prompt_version=prompt_version,
                    response_json=payload,
                )
            )
        db.commit()

    def _execute_with_retry(self, fn, max_retries: int = 2):
        sem = _get_semaphore()
        attempt = 0
        while True:
            try:
                with sem:
                    return fn()
            except ClientError as exc:
                code = getattr(exc, "code", None)
                if code == 429:
                    retry_after = _extract_retry_after(exc)
                    if attempt >= max_retries:
                        raise GeminiRateLimitError(
                            f"Gemini rate limit exceeded (429): {exc}", retry_after=retry_after
                        ) from exc
                    sleep_s = retry_after if retry_after is not None else (2 ** attempt) + random.uniform(0.2, 0.8)
                    time.sleep(min(sleep_s, 10.0))
                    attempt += 1
                    continue
                # Never retry invalid requests, auth failures, or missing models
                raise GeminiRequestError(f"Gemini client error ({code}): {exc}") from exc
            except (ServerError, httpx.TimeoutException, httpx.TransportError) as exc:
                if attempt >= max_retries:
                    raise GeminiRequestError(f"Gemini transient error after retries: {exc}") from exc
                sleep_s = (2 ** attempt) + random.uniform(0.2, 0.8)
                time.sleep(min(sleep_s, 8.0))
                attempt += 1
            except APIError as exc:
                code = getattr(exc, "code", None)
                if code == 429:
                    raise GeminiRateLimitError(f"Gemini rate limit exceeded (429): {exc}") from exc
                raise GeminiRequestError(f"Gemini API error ({code}): {exc}") from exc

    def generate_text_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        content_hash: str,
        prompt_version: str = "v1",
        db: Session | None = None,
        project_id: str | None = None,
        model_id: str | None = None,
    ) -> dict[str, Any]:
        model = model_id or self.settings.GEMINI_TEXT_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": model, "tokens": 0, "data": cached}

        self._check_and_increment_budget(db, model, project_id)

        def _call():
            return self.client.models.generate_content(
                model=model,
                contents=user_prompt,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=0.1,
                    response_mime_type="application/json",
                ),
            )

        resp = self._execute_with_retry(_call)
        try:
            parsed = _parse_json_text(getattr(resp, "text", None))
        except json.JSONDecodeError as exc:
            raise GeminiRequestError(f"Gemini returned invalid JSON: {exc}") from exc
        tokens = _extract_total_tokens(resp)
        self._add_tokens_to_budget(db, model, project_id, tokens)
        self._save_cache(db, cache_key, model, prompt_version, parsed)
        return {"cached": False, "model_id": model, "tokens": tokens, "data": parsed}

    def analyze_images_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        images_bytes: list[bytes],
        content_hash: str,
        prompt_version: str = "v1",
        db: Session | None = None,
        project_id: str | None = None,
        model_id: str | None = None,
    ) -> dict[str, Any]:
        max_imgs = self.settings.GEMINI_MAX_IMAGES_PER_REQUEST
        if len(images_bytes) > max_imgs:
            raise GeminiRequestError(
                f"Too many images ({len(images_bytes)}); configured maximum per request is {max_imgs}."
            )
        model = model_id or self.settings.GEMINI_VISION_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": model, "tokens": 0, "data": cached}

        self._check_and_increment_budget(db, model, project_id)

        contents: list[Any] = [user_prompt]
        for img_b in images_bytes:
            contents.append(types.Part.from_bytes(data=img_b, mime_type=_detect_image_mime(img_b)))

        def _call():
            return self.client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    temperature=0.1,
                    response_mime_type="application/json",
                ),
            )

        resp = self._execute_with_retry(_call)
        try:
            parsed = _parse_json_text(getattr(resp, "text", None))
        except json.JSONDecodeError as exc:
            raise GeminiRequestError(f"Gemini vision returned invalid JSON: {exc}") from exc
        tokens = _extract_total_tokens(resp)
        self._add_tokens_to_budget(db, model, project_id, tokens)
        self._save_cache(db, cache_key, model, prompt_version, parsed)
        return {"cached": False, "model_id": model, "tokens": tokens, "data": parsed}

    def transcribe_audio(
        self,
        *,
        audio_bytes: bytes,
        filename: str,
        content_hash: str,
        prompt_version: str = "stt_v1",
        db: Session | None = None,
        project_id: str | None = None,
        model_id: str | None = None,
    ) -> dict[str, Any]:
        primary_model = model_id or self.settings.GEMINI_STT_MODEL
        fallback_model = self.settings.GEMINI_STT_FALLBACK_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, primary_model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": primary_model, "tokens": 0, "data": cached}

        mime_type = _detect_audio_mime(audio_bytes, filename)
        stt_system = (
            "You are a precise construction site audio transcription engine. "
            "Transcribe only words actually spoken. Do not invent facts or quantities. "
            "Return valid JSON matching: "
            '{"text": "full transcript", "segments": [{"start": 0.0, "end": 5.0, "text": "segment text"}]}'
        )
        contents = [
            types.Part.from_bytes(data=audio_bytes, mime_type=mime_type),
            "Transcribe this construction site voice note accurately with timestamps if audible.",
        ]

        def _invoke(target_model: str):
            self._check_and_increment_budget(db, target_model, project_id)
            return self._execute_with_retry(
                lambda: self.client.models.generate_content(
                    model=target_model,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=stt_system,
                        temperature=0.0,
                        response_mime_type="application/json",
                    ),
                )
            )

        used_model = primary_model
        try:
            resp = _invoke(primary_model)
        except GeminiRequestError as exc:
            if fallback_model and fallback_model != primary_model and ("404" in str(exc) or "transient" in str(exc)):
                logger.warning(f"Primary STT model {primary_model} failed ({exc}); trying fallback {fallback_model}.")
                used_model = fallback_model
                resp = _invoke(fallback_model)
            else:
                raise

        try:
            parsed = _parse_json_text(getattr(resp, "text", None))
        except json.JSONDecodeError:
            parsed = {"text": (getattr(resp, "text", "") or "").strip(), "segments": []}

        text = str(parsed.get("text", "") or "").strip()
        segments_raw = parsed.get("segments") or []
        segments: list[dict[str, Any]] = []
        for seg in segments_raw:
            if isinstance(seg, dict):
                segments.append({
                    "start": seg.get("start"),
                    "end": seg.get("end"),
                    "text": str(seg.get("text", "")).strip(),
                })

        payload = {"text": text, "segments": segments}
        tokens = _extract_total_tokens(resp)
        self._add_tokens_to_budget(db, used_model, project_id, tokens)
        self._save_cache(db, cache_key, used_model, prompt_version, payload)
        return {"cached": False, "model_id": used_model, "tokens": tokens, "data": payload}

    def embed_texts(
        self,
        texts: list[str],
        *,
        task_type: str = "RETRIEVAL_DOCUMENT",
        output_dimensionality: int | None = None,
        model_id: str | None = None,
    ) -> list[list[float]]:
        if not texts:
            return []
        model = model_id or self.settings.GEMINI_EMBEDDING_MODEL
        dim = output_dimensionality or self.settings.EMBEDDING_DIM
        vectors: list[list[float]] = []

        batch_size = 50
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]

            def _call(b=batch):
                return self.client.models.embed_content(
                    model=model,
                    contents=b,
                    config=types.EmbedContentConfig(
                        output_dimensionality=dim,
                        task_type=task_type,
                    ),
                )

            resp = self._execute_with_retry(_call)
            for emb in getattr(resp, "embeddings", None) or []:
                vals = [float(x) for x in emb.values]
                vectors.append(_l2_normalize(vals) if dim < 3072 else vals)
        return vectors
