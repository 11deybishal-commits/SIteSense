from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field

MILESTONE_STATUSES = Literal[
    "not_started",
    "in_progress",
    "at_risk",
    "delayed",
    "completed_pending_confirmation",
    "completed_confirmed",
    "unknown",
]


class ProjectCreate(BaseModel):
    name: str = Field(min_length=2, max_length=255)
    code: str = Field(min_length=2, max_length=64)
    location_text: str | None = None
    description: str | None = None
    start_date: date | None = None
    target_end_date: date | None = None
    site_name: str = Field(default="Main Site", min_length=2, max_length=255)


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=255)
    location_text: str | None = None
    description: str | None = None
    start_date: date | None = None
    target_end_date: date | None = None
    status: str | None = None


class ProjectOut(BaseModel):
    id: str
    organisation_id: str
    name: str
    code: str
    location_text: str | None = None
    description: str | None = None
    start_date: date | None = None
    target_end_date: date | None = None
    status: str
    created_at: datetime
    zones_count: int = 0
    milestones_count: int = 0
    open_risks_count: int = 0


class ZoneCreate(BaseModel):
    code: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=2, max_length=255)
    parent_zone_id: str | None = None
    description: str | None = None


class ZoneOut(BaseModel):
    id: str
    site_id: str
    code: str
    name: str
    parent_zone_id: str | None = None
    description: str | None = None


class MilestoneCreate(BaseModel):
    task_code: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=2, max_length=255)
    zone_id: str | None = None
    planned_start: date | None = None
    planned_finish: date | None = None
    actual_finish: date | None = None
    status: MILESTONE_STATUSES = "not_started"
    weight: float = Field(default=1.0, ge=0.0)
    predecessor_codes: list[str] = Field(default_factory=list)


class MilestoneUpdate(BaseModel):
    status: MILESTONE_STATUSES | None = None
    actual_finish: date | None = None


class MilestoneOut(BaseModel):
    id: str
    project_id: str
    zone_id: str | None = None
    zone_name: str | None = None
    task_code: str
    name: str
    planned_start: date | None = None
    planned_finish: date | None = None
    actual_finish: date | None = None
    status: str
    weight: float
    predecessor_codes: list[str] = Field(default_factory=list)
    finish_variance_days: int | None = None
    variance_is_estimate: bool = False


class ScheduleImportResult(BaseModel):
    imported_count: int
    updated_count: int
    dependencies_count: int
    warnings: list[str] = Field(default_factory=list)
