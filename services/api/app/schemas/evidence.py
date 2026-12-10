from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


class EvidenceOut(BaseModel):
    id: str
    project_id: str
    zone_id: str | None = None
    zone_name: str | None = None
    document_id: str | None = None
    evidence_type: str
    filename: str
    mime_type: str
    capture_time: datetime | None = None
    sha256: str
    metadata_json: dict[str, Any] = Field(default_factory=dict)
    uploaded_by: str | None = None
    created_at: datetime
    has_thumbnail: bool = False
    extractions: list[dict[str, Any]] = Field(default_factory=list)


class DocumentOut(BaseModel):
    id: str
    project_id: str
    filename: str
    mime_type: str
    sha256: str
    document_type: str
    revision: str
    approval_status: str
    zone_id: str | None = None
    created_at: datetime
    chunks_count: int = 0


class DocumentConfirmRequest(BaseModel):
    document_type: str | None = None
    revision: str | None = None
    approval_status: str = "approved"
    zone_id: str | None = None


class ObservationOut(BaseModel):
    id: str
    project_id: str
    zone_id: str | None = None
    zone_name: str | None = None
    work_package_id: str | None = None
    evidence_id: str | None = None
    observation_type: str
    description: str
    confidence: float | None = None
    review_status: str
    created_by_agent: str | None = None
    is_synthetic_demo: bool = False
    observed_at: datetime


class SiteNoteDraft(BaseModel):
    summary: str = Field(min_length=3, max_length=1500)
    zone_candidate: str | None = None
    work_package_candidate: str | None = None
    material_mentions: list[str] = Field(default_factory=list)
    potential_issues: list[str] = Field(default_factory=list)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
