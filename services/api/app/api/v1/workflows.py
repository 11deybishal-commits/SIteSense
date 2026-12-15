from datetime import date
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import REVIEW_ROLES, WRITE_ROLES, get_current_user, require_roles, verify_project_access
from app.db.models import (
    AgentRun,
    AgentStep,
    DailyUsageCounter,
    Finding,
    Observation,
    ReviewDecision,
    Site,
    User,
    Zone,
)
from app.db.session import get_db
from app.schemas.finding import (
    AgentRunOut,
    AgentStepOut,
    AnalysisRunCreateRequest,
    FindingOut,
    ReviewDecisionOut,
    ReviewDecisionRequest,
)
from app.services.audit_service import record_audit_log
from app.workers.tasks import enqueue_analysis_run

router = APIRouter(tags=["workflows"])


@router.post("/projects/{project_id}/analysis-runs", response_model=AgentRunOut, status_code=status.HTTP_202_ACCEPTED)
def start_analysis_run(
    project_id: str,
    payload: AnalysisRunCreateRequest,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    run = AgentRun(
        project_id=project_id,
        initiated_by=current_user.id,
        workflow_type=payload.task_type,
        status="queued",
        checkpoint_json={"evidence_ids": payload.evidence_ids, "zone_id": payload.zone_id},
    )
    db.add(run)
    record_audit_log(db, current_user.organisation_id, current_user.id, "agent_run.create", "agent_run", run.id)
    db.commit()
    db.refresh(run)

    enqueue_analysis_run(run.id)
    return AgentRunOut(
        id=run.id,
        project_id=run.project_id,
        initiated_by=run.initiated_by,
        workflow_type=run.workflow_type,
        status=run.status,
        started_at=run.started_at,
        finished_at=run.finished_at,
        error_summary=run.error_summary,
        usage_json=run.usage_json,
        created_at=run.created_at,
    )


@router.get("/projects/{project_id}/analysis-runs", response_model=list[AgentRunOut])
def list_analysis_runs(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    runs = (
        db.query(AgentRun)
        .filter(AgentRun.project_id == project_id)
        .order_by(AgentRun.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        AgentRunOut(
            id=r.id,
            project_id=r.project_id,
            initiated_by=r.initiated_by,
            workflow_type=r.workflow_type,
            status=r.status,
            started_at=r.started_at,
            finished_at=r.finished_at,
            error_summary=r.error_summary,
            usage_json=r.usage_json,
            created_at=r.created_at,
        )
        for r in runs
    ]


@router.get("/analysis-runs/{run_id}", response_model=AgentRunOut)
def get_analysis_run(
    run_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Agent run not found")
    verify_project_access(db, run.project_id, current_user)
    return AgentRunOut(
        id=run.id,
        project_id=run.project_id,
        initiated_by=run.initiated_by,
        workflow_type=run.workflow_type,
        status=run.status,
        started_at=run.started_at,
        finished_at=run.finished_at,
        error_summary=run.error_summary,
        usage_json=run.usage_json,
        created_at=run.created_at,
    )


@router.get("/analysis-runs/{run_id}/steps", response_model=list[AgentStepOut])
def get_analysis_run_steps(
    run_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Agent run not found")
    verify_project_access(db, run.project_id, current_user)
    steps = db.query(AgentStep).filter(AgentStep.agent_run_id == run_id).order_by(AgentStep.created_at.asc()).all()
    return [
        AgentStepOut(
            id=s.id,
            agent_run_id=s.agent_run_id,
            node_name=s.node_name,
            status=s.status,
            input_summary=s.input_summary,
            output_summary=s.output_summary,
            model_id=s.model_id,
            duration_ms=s.duration_ms,
            error_json=s.error_json,
            created_at=s.created_at,
        )
        for s in steps
    ]


@router.post("/analysis-runs/{run_id}/cancel")
def cancel_analysis_run(
    run_id: str,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Agent run not found")
    verify_project_access(db, run.project_id, current_user)
    if run.status in ("queued", "running"):
        run.status = "cancelled"
        db.commit()
    return {"id": run.id, "status": run.status}


@router.get("/projects/{project_id}/findings", response_model=list[FindingOut])
def list_findings(
    project_id: str,
    zone_id: str | None = None,
    severity: str | None = None,
    finding_type: str | None = None,
    status_filter: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: z.name for z in zones}

    q = db.query(Finding).filter(Finding.project_id == project_id)
    if zone_id:
        q = q.filter(Finding.zone_id == zone_id)
    if severity:
        q = q.filter(Finding.severity == severity)
    if finding_type:
        q = q.filter(Finding.finding_type == finding_type)
    if status_filter:
        q = q.filter(Finding.status == status_filter)

    rows = q.order_by(Finding.created_at.desc()).limit(100).all()
    return [
        FindingOut(
            id=f.id,
            project_id=f.project_id,
            zone_id=f.zone_id,
            zone_name=zone_map.get(f.zone_id) if f.zone_id else None,
            finding_type=f.finding_type,
            severity=f.severity,
            title=f.title,
            description=f.description,
            confidence=f.confidence,
            score=f.score,
            status=f.status,
            source_refs_json=f.source_refs_json,
            factors_json=f.factors_json,
            proposed_action=f.proposed_action,
            agent_run_id=f.agent_run_id,
            is_synthetic_demo=f.is_synthetic_demo,
            created_at=f.created_at,
        )
        for f in rows
    ]


@router.post("/findings/{finding_id}/review", response_model=ReviewDecisionOut)
def review_finding(
    finding_id: str,
    payload: ReviewDecisionRequest,
    current_user: User = Depends(require_roles(REVIEW_ROLES)),
    db: Session = Depends(get_db),
):
    finding = db.query(Finding).filter(Finding.id == finding_id).first()
    if not finding:
        raise HTTPException(status_code=404, detail="Finding not found")
    verify_project_access(db, finding.project_id, current_user)

    edited = {}
    if payload.edited_title:
        finding.title = payload.edited_title
        edited["title"] = payload.edited_title
    if payload.edited_description:
        finding.description = payload.edited_description
        edited["description"] = payload.edited_description
    if payload.edited_severity:
        finding.severity = payload.edited_severity
        edited["severity"] = payload.edited_severity

    finding.status = payload.decision

    # If confirmed, also confirm linked observations from the same evidence so Site Diary updates
    if payload.decision == "confirmed" and finding.source_refs_json:
        ev_ids = [r.get("evidence_id") for r in finding.source_refs_json if r.get("evidence_id")]
        if ev_ids:
            db.query(Observation).filter(
                Observation.project_id == finding.project_id,
                Observation.evidence_id.in_(ev_ids),
                Observation.review_status == "pending_review",
            ).update({"review_status": "confirmed"}, synchronize_session=False)

    decision = ReviewDecision(
        finding_id=finding.id,
        reviewer_id=current_user.id,
        decision=payload.decision,
        edited_payload_json=edited or None,
        comment=payload.comment,
    )
    db.add(decision)
    record_audit_log(
        db,
        current_user.organisation_id,
        current_user.id,
        f"finding.{payload.decision}",
        "finding",
        finding.id,
        metadata={"comment": payload.comment},
    )
    db.commit()
    db.refresh(decision)
    return ReviewDecisionOut(
        id=decision.id,
        finding_id=decision.finding_id,
        reviewer_id=decision.reviewer_id,
        decision=decision.decision,
        comment=decision.comment,
        created_at=decision.created_at,
    )


@router.get("/usage-summary")
def get_usage_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    today = date.today()
    rows = db.query(DailyUsageCounter).filter(DailyUsageCounter.usage_date == today).all()
    return {
        "date": str(today),
        "total_requests": sum(r.request_count for r in rows),
        "daily_budget": settings.GEMINI_DAILY_REQUEST_BUDGET,
        "total_tokens": sum(r.token_count for r in rows),
        "by_model": [
            {"model_id": r.model_id, "project_id": r.project_id, "requests": r.request_count, "tokens": r.token_count}
            for r in rows
        ],
    }
