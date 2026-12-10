import base64
import hashlib
import json
import random
import threading
import time
from datetime import date
from typing import Any
import groq
from groq import Groq
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.models import DailyUsageCounter, ModelResponseCache

logger = get_logger(__name__)


class GroqConfigurationError(Exception):
    pass


class GroqRateLimitError(Exception):
    def __init__(self, message: str, retry_after: float | None = None):
        super().__init__(message)
        self.retry_after = retry_after


class GroqRequestError(Exception):
    pass


_concurrency_semaphore: threading.Semaphore | None = None
_sem_lock = threading.Lock()


def _get_semaphore() -> threading.Semaphore:
    global _concurrency_semaphore
    with _sem_lock:
        if _concurrency_semaphore is None:
            settings = get_settings()
            _concurrency_semaphore = threading.Semaphore(max(1, settings.GROQ_MAX_CONCURRENT_REQUESTS))
        return _concurrency_semaphore


def _build_cache_key(content_hash: str, prompt_version: str, model_id: str) -> str:
    raw = f"{content_hash}:{prompt_version}:{model_id}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class GroqProvider:
    """Provider adapter for Groq text, vision, and speech-to-text with free-tier safeguards."""

    def __init__(self, api_key: str | None = None):
        settings = get_settings()
        self.settings = settings
        self.api_key = api_key if api_key is not None else settings.GROQ_API_KEY
        self._client: Groq | None = None

    @property
    def client(self) -> Groq:
        if not self.api_key:
            raise GroqConfigurationError(
                "GROQ_API_KEY is not configured. Set GROQ_API_KEY in backend environment variables."
            )
        if self._client is None:
            self._client = Groq(api_key=self.api_key, timeout=self.settings.GROQ_TIMEOUT_SECONDS)
        return self._client

    def _check_and_increment_budget(self, db: Session | None, model_id: str, project_id: str | None, tokens: int = 0) -> None:
        if db is None:
            return
        today = date.today()
        total_today = (
            db.query(DailyUsageCounter)
            .filter(DailyUsageCounter.usage_date == today)
            .all()
        )
        total_requests = sum(r.request_count for r in total_today)
        if total_requests >= self.settings.GROQ_DAILY_REQUEST_BUDGET:
            raise GroqRateLimitError(
                f"Daily Groq request budget ({self.settings.GROQ_DAILY_REQUEST_BUDGET}) reached.",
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

    def _get_cached(self, db: Session | None, cache_key: str) -> dict[str, Any] | None:
        if db is None:
            return None
        row = db.query(ModelResponseCache).filter(ModelResponseCache.cache_key == cache_key).first()
        return row.response_json if row else None

    def _save_cache(self, db: Session | None, cache_key: str, model_id: str, prompt_version: str, payload: dict[str, Any]) -> None:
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
            except groq.RateLimitError as exc:
                retry_after = None
                if getattr(exc, "response", None) is not None:
                    ra = exc.response.headers.get("retry-after")
                    if ra:
                        try:
                            retry_after = float(ra)
                        except ValueError:
                            retry_after = None
                if attempt >= max_retries:
                    raise GroqRateLimitError(
                        f"Groq rate limit exceeded: {exc}", retry_after=retry_after
                    ) from exc
                sleep_s = retry_after if retry_after is not None else (2 ** attempt) + random.uniform(0.2, 0.8)
                time.sleep(min(sleep_s, 10.0))
                attempt += 1
            except (groq.AuthenticationError, groq.BadRequestError, groq.PermissionDeniedError, groq.NotFoundError) as exc:
                # Never retry invalid requests or auth failures
                raise GroqRequestError(f"Groq request error ({type(exc).__name__}): {exc}") from exc
            except (groq.APITimeoutError, groq.APIConnectionError, groq.InternalServerError) as exc:
                if attempt >= max_retries:
                    raise GroqRequestError(f"Groq transient error after retries: {exc}") from exc
                sleep_s = (2 ** attempt) + random.uniform(0.2, 0.8)
                time.sleep(min(sleep_s, 8.0))
                attempt += 1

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
        model = model_id or self.settings.GROQ_TEXT_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": model, "data": cached}

        self._check_and_increment_budget(db, model, project_id)

        def _call():
            return self.client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
            )

        resp = self._execute_with_retry(_call)
        content = resp.choices[0].message.content or "{}"
        parsed = json.loads(content)
        usage = getattr(resp, "usage", None)
        tokens = int(getattr(usage, "total_tokens", 0) or 0)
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
        max_imgs = self.settings.GROQ_MAX_IMAGES_PER_REQUEST
        if len(images_bytes) > max_imgs:
            raise GroqRequestError(
                f"Too many images ({len(images_bytes)}); configured maximum per request is {max_imgs}."
            )
        model = model_id or self.settings.GROQ_VISION_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": model, "data": cached}

        self._check_and_increment_budget(db, model, project_id)

        content_parts: list[dict[str, Any]] = [{"type": "text", "text": user_prompt}]
        for img_b in images_bytes:
            b64 = base64.b64encode(img_b).decode("ascii")
            content_parts.append({
                "type": "image_url",
                "image_url": {"url": f"data:image/jpeg;base64,{b64}"},
            })

        def _call():
            return self.client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": content_parts},
                ],
                response_format={"type": "json_object"},
                temperature=0.1,
            )

        resp = self._execute_with_retry(_call)
        content = resp.choices[0].message.content or "{}"
        parsed = json.loads(content)
        usage = getattr(resp, "usage", None)
        tokens = int(getattr(usage, "total_tokens", 0) or 0)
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
        model = model_id or self.settings.GROQ_STT_MODEL
        cache_key = _build_cache_key(content_hash, prompt_version, model)
        cached = self._get_cached(db, cache_key)
        if cached is not None:
            return {"cached": True, "model_id": model, "data": cached}

        self._check_and_increment_budget(db, model, project_id)

        def _call():
            return self.client.audio.transcriptions.create(
                file=(filename, audio_bytes),
                model=model,
                response_format="verbose_json",
            )

        resp = self._execute_with_retry(_call)
        text = getattr(resp, "text", "") or ""
        segments_raw = getattr(resp, "segments", None) or []
        segments = []
        for seg in segments_raw:
            if isinstance(seg, dict):
                segments.append({
                    "start": seg.get("start"),
                    "end": seg.get("end"),
                    "text": seg.get("text", "").strip(),
                })
            else:
                segments.append({
                    "start": getattr(seg, "start", None),
                    "end": getattr(seg, "end", None),
                    "text": str(getattr(seg, "text", "")).strip(),
                })

        payload = {"text": text.strip(), "segments": segments}
        self._save_cache(db, cache_key, model, prompt_version, payload)
        return {"cached": False, "model_id": model, "data": payload}
