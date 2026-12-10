from datetime import date, datetime
from typing import Any, Literal
from pydantic import BaseModel, Field


class FindingOut(BaseModel):
    id: str
    project_id: str
    zone_id: str | None = None
    zone_name: str | None = None
    finding_type: str
    severity: str
    title: str
    description: str
    confidence: float | None = None
    score: int | None = None
    status: str
    source_refs_json: list[dict[str, Any]] = Field(default_factory=list)
    factors_json: list[str] = Field(default_factory=list)
    proposed_action: str | None = None
    agent_run_id: str | None = None
    is_synthetic_demo: bool = False
    created_at: datetime


class ReviewDecisionRequest(BaseModel):
    decision: Literal["confirmed", "rejected", "needs_follow_up"]
    comment: str | None = None
    edited_title: str | None = None
    edited_description: str | None = None
    edited_severity: Literal["low", "medium", "high", "critical"] | None = None


class ReviewDecisionOut(BaseModel):
    id: str
    finding_id: str
    reviewer_id: str | None = None
    decision: str
    comment: str | None = None
    created_at: datetime


class AnalysisRunCreateRequest(BaseModel):
    evidence_ids: list[str] = Field(default_factory=list)
    task_type: Literal["evidence_analysis", "progress_review", "weekly_report"] = "evidence_analysis"
    zone_id: str | None = None
    notes: str | None = None


class AgentRunOut(BaseModel):
    id: str
    project_id: str
    initiated_by: str | None = None
    workflow_type: str
    status: str
    started_at: datetime | None = None
    finished_at: datetime | None = None
    error_summary: str | None = None
    usage_json: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class AgentStepOut(BaseModel):
    id: str
    agent_run_id: str
    node_name: str
    status: str
    input_summary: str | None = None
    output_summary: str | None = None
    model_id: str | None = None
    duration_ms: int | None = None
    error_json: dict[str, Any] | None = None
    created_at: datetime


class ReportCreateRequest(BaseModel):
    title: str = Field(default="Weekly Site Progress & Risk Report", min_length=3, max_length=255)
    period_start: date
    period_end: date


class ReportOut(BaseModel):
    id: str
    project_id: str
    title: str
    period_start: date
    period_end: date
    status: str
    summary_json: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime


class MaterialItemCreate(BaseModel):
    item_code: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=2, max_length=255)
    unit: str = Field(min_length=1, max_length=32)
    planned_quantity: float = Field(ge=0.0)


class MaterialTransactionCreate(BaseModel):
    material_item_id: str
    transaction_type: Literal["opening", "received", "issued"]
    quantity: float = Field(gt=0.0)
    transaction_date: date
    reference: str | None = None


class MaterialSummaryOut(BaseModel):
    id: str
    item_code: str
    name: str
    unit: str
    planned_quantity: float
    opening_stock: float
    received_quantity: float
    issued_quantity: float
    available_stock: float
    shortage_quantity: float
    status: str


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=500)
    top_k: int = Field(default=6, ge=1, le=20)
    zone_id: str | None = None
    include_superseded: bool = False


class KnowledgePassageOut(BaseModel):
    chunk_id: str
    document_id: str
    document_name: str
    revision: str
    approval_status: str
    content: str
    score: float
    metadata: dict[str, Any] = Field(default_factory=dict)


class DashboardSummaryOut(BaseModel):
    project_id: str
    total_zones: int
    total_milestones: int
    completed_confirmed_milestones: int
    delayed_milestones: int
    at_risk_milestones: int
    total_evidence: int
    pending_review_findings: int
    confirmed_findings: int
    high_or_critical_risks: int
    material_shortages_count: int
    latest_agent_run_status: str | None = None
