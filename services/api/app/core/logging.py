import json
import logging
import re
from datetime import datetime, timezone
from typing import Any

_REDACT_PATTERNS = [
    (re.compile(r"(AIza[0-9A-Za-z_\-]{20,})"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"(AQ\.[0-9A-Za-z_\-]{20,})"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"(gsk_[A-Za-z0-9_\-]+)"), "[REDACTED_GROQ_KEY]"),
    (re.compile(r"(Bearer\s+[A-Za-z0-9\-_\.]+)", re.IGNORECASE), "Bearer [REDACTED]"),
]


def redact_sensitive(text: str) -> str:
    result = text
    for pattern, replacement in _REDACT_PATTERNS:
        result = pattern.sub(replacement, result)
    return result


class StructuredFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "ts": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_sensitive(record.getMessage()),
        }
        if hasattr(record, "extra_fields") and isinstance(record.extra_fields, dict):
            for k, v in record.extra_fields.items():
                payload[k] = redact_sensitive(str(v)) if isinstance(v, str) else v
        if record.exc_info:
            payload["exception"] = redact_sensitive(self.formatException(record.exc_info))
        return json.dumps(payload, default=str)


def setup_logging(level: str = "INFO") -> None:
    handler = logging.StreamHandler()
    handler.setFormatter(StructuredFormatter())
    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(getattr(logging, level.upper(), logging.INFO))


def get_logger(name: str) -> logging.Logger:
    return logging.getLogger(name)
