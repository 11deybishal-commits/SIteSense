from typing import Literal
from pydantic import BaseModel, Field
from app.schemas.common import EvidenceReference


class VisualObservation(BaseModel):
    observation_type: Literal[
        "work_activity",
        "visible_material",
        "equipment",
        "site_condition",
        "potential_safety_concern",
        "potential_quality_concern",
        "unknown",
    ]
    description: str = Field(min_length=5, max_length=1000)
    zone_candidate: str | None = None
    work_package_candidate: str | None = None
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    limitations: list[str] = Field(default_factory=list)
    evidence: list[EvidenceReference] = Field(default_factory=list)


class VisualAnalysisOutput(BaseModel):
    observations: list[VisualObservation] = Field(default_factory=list)
    overall_summary: str = ""
    insufficient_visual_evidence: bool = False


class ScopeReference(BaseModel):
    item_label: str
    specification_excerpt: str
    zone_hint: str | None = None
    revision: str | None = None
    evidence: list[EvidenceReference] = Field(default_factory=list)


class ProgressAssessment(BaseModel):
    milestone_id: str | None = None
    status_candidate: Literal[
        "not_started",
        "in_progress",
        "at_risk",
        "delayed",
        "completed_pending_confirmation",
        "unknown",
    ]
    summary: str
    evidence: list[EvidenceReference] = Field(default_factory=list)
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    missing_information: list[str] = Field(default_factory=list)


class RiskFinding(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=5, max_length=2000)
    severity: Literal["low", "medium", "high", "critical"]
    score: int = Field(ge=0, le=100)
    contributing_factors: list[str] = Field(default_factory=list)
    recommended_follow_up: str
    evidence: list[EvidenceReference] = Field(default_factory=list)
    review_status: Literal["pending_review"] = "pending_review"


class SafetyObservation(BaseModel):
    title: str = Field(min_length=3, max_length=255)
    description: str = Field(min_length=5, max_length=1500)
    category: Literal["safety", "quality"] = "safety"
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    recommended_follow_up: str
    evidence: list[EvidenceReference] = Field(default_factory=list)


class MaterialAlert(BaseModel):
    item_code: str | None = None
    item_name: str
    alert_type: Literal["shortage", "data_gap", "delivery_delay", "excess_consumption"]
    shortage_quantity: float | None = None
    unit: str | None = None
    description: str
    evidence: list[EvidenceReference] = Field(default_factory=list)


class AgentPlan(BaseModel):
    task_type: str
    selected_nodes: list[str]
    rationale: str


class VerifierResult(BaseModel):
    is_valid: bool
    errors: list[str] = Field(default_factory=list)
    verified_findings_count: int = 0
