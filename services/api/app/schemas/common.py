from typing import Any, Generic, TypeVar
from pydantic import BaseModel, Field

T = TypeVar("T")


class ErrorResponse(BaseModel):
    detail: str
    code: str | None = None
    context: dict[str, Any] | None = None


class PaginatedResponse(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class EvidenceReference(BaseModel):
    evidence_id: str
    source_filename: str | None = None
    source_type: str | None = None
    page_number: int | None = None
    timestamp_seconds: float | None = None
    sheet_name: str | None = None
    row_number: int | None = None
    extraction_method: str | None = None
    model_id: str | None = None
    prompt_version: str | None = None
    excerpt: str | None = None
