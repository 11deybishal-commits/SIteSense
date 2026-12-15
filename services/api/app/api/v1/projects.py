import csv
import io
from datetime import date
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.ai.rag.retriever import retrieve_knowledge
from app.core.security import WRITE_ROLES, get_current_user, require_roles, verify_project_access
from app.db.models import (
    AgentRun,
    Evidence,
    Finding,
    MaterialItem,
    MaterialTransaction,
    Milestone,
    MilestoneDependency,
    Observation,
    Project,
    Site,
    User,
    Zone,
)
from app.db.session import get_db
from app.schemas.evidence import ObservationOut
from app.schemas.finding import (
    DashboardSummaryOut,
    FindingOut,
    KnowledgePassageOut,
    KnowledgeSearchRequest,
    MaterialItemCreate,
    MaterialSummaryOut,
    MaterialTransactionCreate,
)
from app.schemas.project import (
    MilestoneCreate,
    MilestoneOut,
    MilestoneUpdate,
    ProjectCreate,
    ProjectOut,
    ProjectUpdate,
    ScheduleImportResult,
    ZoneCreate,
    ZoneOut,
)
from app.services.audit_service import record_audit_log
from app.services.construction_logic import (
    calculate_material_stock,
    calculate_schedule_variance,
    validate_schedule_dependencies,
)

router = APIRouter(prefix="/projects", tags=["projects"])


def _project_to_out(db: Session, p: Project) -> ProjectOut:
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == p.id).all()]
    zones_count = db.query(Zone).filter(Zone.site_id.in_(site_ids)).count() if site_ids else 0
    milestones_count = db.query(Milestone).filter(Milestone.project_id == p.id).count()
    open_risks = (
        db.query(Finding)
        .filter(
            Finding.project_id == p.id,
            Finding.finding_type == "risk",
            Finding.severity.in_(["high", "critical"]),
            Finding.status != "rejected",
        )
        .count()
    )
    return ProjectOut(
        id=p.id,
        organisation_id=p.organisation_id,
        name=p.name,
        code=p.code,
        location_text=p.location_text,
        description=p.description,
        start_date=p.start_date,
        target_end_date=p.target_end_date,
        status=p.status,
        created_at=p.created_at,
        zones_count=zones_count,
        milestones_count=milestones_count,
        open_risks_count=open_risks,
    )


@router.get("", response_model=list[ProjectOut])
def list_projects(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    projects = (
        db.query(Project)
        .filter(Project.organisation_id == current_user.organisation_id)
        .order_by(Project.created_at.desc())
        .all()
    )
    return [_project_to_out(db, p) for p in projects]


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(
    payload: ProjectCreate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    project = Project(
        organisation_id=current_user.organisation_id,
        name=payload.name,
        code=payload.code,
        location_text=payload.location_text,
        description=payload.description,
        start_date=payload.start_date,
        target_end_date=payload.target_end_date,
        status="active",
    )
    db.add(project)
    db.flush()

    db.add(Site(project_id=project.id, name=payload.site_name, address_text=payload.location_text))
    record_audit_log(db, current_user.organisation_id, current_user.id, "project.create", "project", project.id)
    db.commit()
    db.refresh(project)
    return _project_to_out(db, project)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    project = verify_project_access(db, project_id, current_user)
    return _project_to_out(db, project)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: str,
    payload: ProjectUpdate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    project = verify_project_access(db, project_id, current_user)
    for field, val in payload.model_dump(exclude_unset=True).items():
        setattr(project, field, val)
    record_audit_log(db, current_user.organisation_id, current_user.id, "project.update", "project", project.id)
    db.commit()
    db.refresh(project)
    return _project_to_out(db, project)


@router.get("/{project_id}/zones", response_model=list[ZoneOut])
def list_zones(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    if not site_ids:
        return []
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).order_by(Zone.code).all()
    return [
        ZoneOut(
            id=z.id,
            site_id=z.site_id,
            code=z.code,
            name=z.name,
            parent_zone_id=z.parent_zone_id,
            description=z.description,
        )
        for z in zones
    ]


@router.post("/{project_id}/zones", response_model=ZoneOut, status_code=status.HTTP_201_CREATED)
def create_zone(
    project_id: str,
    payload: ZoneCreate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site = db.query(Site).filter(Site.project_id == project_id).first()
    if not site:
        site = Site(project_id=project_id, name="Main Site")
        db.add(site)
        db.flush()

    zone = Zone(
        site_id=site.id,
        code=payload.code,
        name=payload.name,
        parent_zone_id=payload.parent_zone_id,
        description=payload.description,
    )
    db.add(zone)
    record_audit_log(db, current_user.organisation_id, current_user.id, "zone.create", "zone", zone.id)
    db.commit()
    db.refresh(zone)
    return ZoneOut(
        id=zone.id,
        site_id=zone.site_id,
        code=zone.code,
        name=zone.name,
        parent_zone_id=zone.parent_zone_id,
        description=zone.description,
    )


@router.get("/{project_id}/milestones", response_model=list[MilestoneOut])
def list_milestones(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: z.name for z in zones}

    milestones = db.query(Milestone).filter(Milestone.project_id == project_id).order_by(Milestone.task_code).all()
    ms_code_by_id = {m.id: m.task_code for m in milestones}
    deps = db.query(MilestoneDependency).all()
    preds_by_id: dict[str, list[str]] = {}
    for d in deps:
        if d.predecessor_milestone_id in ms_code_by_id:
            preds_by_id.setdefault(d.milestone_id, []).append(ms_code_by_id[d.predecessor_milestone_id])

    out: list[MilestoneOut] = []
    for m in milestones:
        var_days, is_est = calculate_schedule_variance(m.planned_finish, m.actual_finish)
        out.append(
            MilestoneOut(
                id=m.id,
                project_id=m.project_id,
                zone_id=m.zone_id,
                zone_name=zone_map.get(m.zone_id) if m.zone_id else None,
                task_code=m.task_code,
                name=m.name,
                planned_start=m.planned_start,
                planned_finish=m.planned_finish,
                actual_finish=m.actual_finish,
                status=m.status,
                weight=m.weight,
                predecessor_codes=preds_by_id.get(m.id, []),
                finish_variance_days=var_days,
                variance_is_estimate=is_est,
            )
        )
    return out


@router.post("/{project_id}/milestones", response_model=MilestoneOut, status_code=status.HTTP_201_CREATED)
def create_milestone(
    project_id: str,
    payload: MilestoneCreate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    ms = Milestone(
        project_id=project_id,
        zone_id=payload.zone_id,
        task_code=payload.task_code,
        name=payload.name,
        planned_start=payload.planned_start,
        planned_finish=payload.planned_finish,
        actual_finish=payload.actual_finish,
        status=payload.status,
        weight=payload.weight,
    )
    db.add(ms)
    db.flush()

    if payload.predecessor_codes:
        preds = (
            db.query(Milestone)
            .filter(Milestone.project_id == project_id, Milestone.task_code.in_(payload.predecessor_codes))
            .all()
        )
        for p in preds:
            db.add(MilestoneDependency(milestone_id=ms.id, predecessor_milestone_id=p.id))

    db.commit()
    db.refresh(ms)
    var_days, is_est = calculate_schedule_variance(ms.planned_finish, ms.actual_finish)
    return MilestoneOut(
        id=ms.id,
        project_id=ms.project_id,
        zone_id=ms.zone_id,
        task_code=ms.task_code,
        name=ms.name,
        planned_start=ms.planned_start,
        planned_finish=ms.planned_finish,
        actual_finish=ms.actual_finish,
        status=ms.status,
        weight=ms.weight,
        predecessor_codes=payload.predecessor_codes,
        finish_variance_days=var_days,
        variance_is_estimate=is_est,
    )


@router.patch("/{project_id}/milestones/{milestone_id}", response_model=MilestoneOut)
def update_milestone(
    project_id: str,
    milestone_id: str,
    payload: MilestoneUpdate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    ms = db.query(Milestone).filter(Milestone.id == milestone_id, Milestone.project_id == project_id).first()
    if not ms:
        raise HTTPException(status_code=404, detail="Milestone not found")
    if payload.status is not None:
        ms.status = payload.status
    if payload.actual_finish is not None:
        ms.actual_finish = payload.actual_finish
    record_audit_log(
        db,
        current_user.organisation_id,
        current_user.id,
        "milestone.update",
        "milestone",
        ms.id,
        metadata={"status": ms.status},
    )
    db.commit()
    db.refresh(ms)
    var_days, is_est = calculate_schedule_variance(ms.planned_finish, ms.actual_finish)
    return MilestoneOut(
        id=ms.id,
        project_id=ms.project_id,
        zone_id=ms.zone_id,
        task_code=ms.task_code,
        name=ms.name,
        planned_start=ms.planned_start,
        planned_finish=ms.planned_finish,
        actual_finish=ms.actual_finish,
        status=ms.status,
        weight=ms.weight,
        predecessor_codes=[],
        finish_variance_days=var_days,
        variance_is_estimate=is_est,
    )


@router.post("/{project_id}/schedule/import", response_model=ScheduleImportResult)
async def import_schedule_csv(
    project_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    raw = await file.read()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(text))
    rows = list(reader)
    if not rows:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Schedule CSV is empty")

    task_codes: list[str] = []
    seen_codes: set[str] = set()
    edges: list[tuple[str, str]] = []
    warnings: list[str] = []

    for idx, r in enumerate(rows, start=2):
        tc = (r.get("task_code") or "").strip()
        if not tc:
            raise HTTPException(status_code=400, detail=f"Row {idx}: missing task_code")
        if tc in seen_codes:
            raise HTTPException(status_code=400, detail=f"Row {idx}: duplicate task_code '{tc}'")
        seen_codes.add(tc)
        task_codes.append(tc)
        preds = [p.strip() for p in (r.get("predecessor_codes") or "").split(";") if p.strip()]
        for p in preds:
            edges.append((tc, p))

    existing_milestones = db.query(Milestone).filter(Milestone.project_id == project_id).all()
    existing_by_code = {m.task_code: m for m in existing_milestones}
    existing_code_by_id = {m.id: m.task_code for m in existing_milestones}
    existing_deps = (
        db.query(MilestoneDependency)
        .filter(MilestoneDependency.milestone_id.in_(list(existing_code_by_id.keys())))
        .all()
        if existing_code_by_id
        else []
    )
    existing_edges = [
        (existing_code_by_id[d.milestone_id], existing_code_by_id[d.predecessor_milestone_id])
        for d in existing_deps
        if d.milestone_id in existing_code_by_id and d.predecessor_milestone_id in existing_code_by_id
    ]
    all_task_codes = list(seen_codes | set(existing_by_code.keys()))
    all_edges = existing_edges + edges

    dep_errors = validate_schedule_dependencies(all_task_codes, all_edges)
    if dep_errors:
        raise HTTPException(status_code=400, detail="; ".join(dep_errors))

    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_by_code = {z.code: z.id for z in zones}

    imported = 0
    updated = 0
    ms_by_code: dict[str, Milestone] = dict(existing_by_code)
    for r in rows:
        tc = r["task_code"].strip()
        zcode = (r.get("zone_code") or "").strip()
        zid = zone_by_code.get(zcode)
        if zcode and not zid:
            warnings.append(f"Task {tc}: zone_code '{zcode}' not found")
        ps = date.fromisoformat(r["planned_start"].strip()) if (r.get("planned_start") or "").strip() else None
        pf = date.fromisoformat(r["planned_finish"].strip()) if (r.get("planned_finish") or "").strip() else None
        if ps and pf and pf < ps:
            raise HTTPException(status_code=400, detail=f"Task {tc}: planned_finish precedes planned_start")

        existing = db.query(Milestone).filter(Milestone.project_id == project_id, Milestone.task_code == tc).first()
        if existing:
            existing.name = (r.get("task_name") or existing.name).strip()
            existing.zone_id = zid or existing.zone_id
            existing.planned_start = ps
            existing.planned_finish = pf
            existing.weight = float(r.get("weight") or 1.0)
            ms_by_code[tc] = existing
            updated += 1
        else:
            ms = Milestone(
                project_id=project_id,
                zone_id=zid,
                task_code=tc,
                name=(r.get("task_name") or tc).strip(),
                planned_start=ps,
                planned_finish=pf,
                status=(r.get("status") or "not_started").strip(),
                weight=float(r.get("weight") or 1.0),
            )
            db.add(ms)
            db.flush()
            ms_by_code[tc] = ms
            imported += 1

    dep_count = 0
    for tc, pred_code in edges:
        ms = ms_by_code[tc]
        pred = ms_by_code[pred_code]
        exists = (
            db.query(MilestoneDependency)
            .filter(MilestoneDependency.milestone_id == ms.id, MilestoneDependency.predecessor_milestone_id == pred.id)
            .first()
        )
        if not exists:
            db.add(MilestoneDependency(milestone_id=ms.id, predecessor_milestone_id=pred.id))
            dep_count += 1

    record_audit_log(db, current_user.organisation_id, current_user.id, "schedule.import", "project", project_id)
    db.commit()
    return ScheduleImportResult(
        imported_count=imported,
        updated_count=updated,
        dependencies_count=dep_count,
        warnings=warnings,
    )


@router.get("/{project_id}/dashboard-summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    total_zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).count() if site_ids else 0
    milestones = db.query(Milestone).filter(Milestone.project_id == project_id).all()
    total_ev = db.query(Evidence).filter(Evidence.project_id == project_id, Evidence.is_deleted.is_(False)).count()
    pending = db.query(Finding).filter(Finding.project_id == project_id, Finding.status == "pending_review").count()
    confirmed = db.query(Finding).filter(Finding.project_id == project_id, Finding.status == "confirmed").count()
    high_risks = (
        db.query(Finding)
        .filter(
            Finding.project_id == project_id,
            Finding.finding_type == "risk",
            Finding.severity.in_(["high", "critical"]),
            Finding.status != "rejected",
        )
        .count()
    )

    mat_items = db.query(MaterialItem).filter(MaterialItem.project_id == project_id).all()
    shortages = 0
    for mi in mat_items:
        txs = db.query(MaterialTransaction).filter(MaterialTransaction.material_item_id == mi.id).all()
        calc = calculate_material_stock(
            mi.planned_quantity,
            sum(t.quantity for t in txs if t.transaction_type == "opening"),
            sum(t.quantity for t in txs if t.transaction_type == "received"),
            sum(t.quantity for t in txs if t.transaction_type == "issued"),
        )
        if calc["status"] == "shortage":
            shortages += 1

    latest_run = (
        db.query(AgentRun)
        .filter(AgentRun.project_id == project_id)
        .order_by(AgentRun.created_at.desc())
        .first()
    )

    return DashboardSummaryOut(
        project_id=project_id,
        total_zones=total_zones,
        total_milestones=len(milestones),
        completed_confirmed_milestones=sum(1 for m in milestones if m.status == "completed_confirmed"),
        delayed_milestones=sum(1 for m in milestones if m.status == "delayed"),
        at_risk_milestones=sum(1 for m in milestones if m.status == "at_risk"),
        total_evidence=total_ev,
        pending_review_findings=pending,
        confirmed_findings=confirmed,
        high_or_critical_risks=high_risks,
        material_shortages_count=shortages,
        latest_agent_run_status=latest_run.status if latest_run else None,
    )


@router.get("/{project_id}/progress-trend")
def get_progress_trend(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    milestones = db.query(Milestone).filter(Milestone.project_id == project_id).order_by(Milestone.planned_finish).all()
    return [
        {
            "task_code": m.task_code,
            "name": m.name,
            "planned_finish": str(m.planned_finish) if m.planned_finish else None,
            "status": m.status,
            "weight": m.weight,
        }
        for m in milestones
    ]


@router.get("/{project_id}/risk-register", response_model=list[FindingOut])
def get_risk_register(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: z.name for z in zones}

    risks = (
        db.query(Finding)
        .filter(Finding.project_id == project_id, Finding.finding_type.in_(["risk", "safety", "quality"]))
        .order_by(Finding.score.desc().nullslast(), Finding.created_at.desc())
        .all()
    )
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
        for f in risks
    ]


@router.get("/{project_id}/material-summary", response_model=list[MaterialSummaryOut])
def get_material_summary(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    items = db.query(MaterialItem).filter(MaterialItem.project_id == project_id).order_by(MaterialItem.item_code).all()
    out: list[MaterialSummaryOut] = []
    for mi in items:
        txs = db.query(MaterialTransaction).filter(MaterialTransaction.material_item_id == mi.id).all()
        opening = sum(t.quantity for t in txs if t.transaction_type == "opening")
        received = sum(t.quantity for t in txs if t.transaction_type == "received")
        issued = sum(t.quantity for t in txs if t.transaction_type == "issued")
        calc = calculate_material_stock(mi.planned_quantity, opening, received, issued)
        out.append(
            MaterialSummaryOut(
                id=mi.id,
                item_code=mi.item_code,
                name=mi.name,
                unit=mi.unit,
                planned_quantity=mi.planned_quantity,
                opening_stock=opening,
                received_quantity=received,
                issued_quantity=issued,
                available_stock=calc["available_stock"] or 0.0,
                shortage_quantity=calc["shortage_quantity"] or 0.0,
                status=calc["status"],
            )
        )
    return out


@router.post("/{project_id}/materials", status_code=status.HTTP_201_CREATED)
def add_material_item(
    project_id: str,
    payload: MaterialItemCreate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    mi = MaterialItem(
        project_id=project_id,
        item_code=payload.item_code,
        name=payload.name,
        unit=payload.unit,
        planned_quantity=payload.planned_quantity,
    )
    db.add(mi)
    db.commit()
    db.refresh(mi)
    return {"id": mi.id, "item_code": mi.item_code, "name": mi.name}


@router.post("/{project_id}/material-transactions", status_code=status.HTTP_201_CREATED)
def add_material_transaction(
    project_id: str,
    payload: MaterialTransactionCreate,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    tx = MaterialTransaction(
        project_id=project_id,
        material_item_id=payload.material_item_id,
        transaction_type=payload.transaction_type,
        quantity=payload.quantity,
        transaction_date=payload.transaction_date,
        reference=payload.reference,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)
    return {"id": tx.id, "status": "recorded"}


@router.get("/{project_id}/site-diary", response_model=list[ObservationOut])
def get_site_diary(
    project_id: str,
    zone_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: z.name for z in zones}

    q = db.query(Observation).filter(Observation.project_id == project_id)
    if zone_id:
        q = q.filter(Observation.zone_id == zone_id)
    rows = q.order_by(Observation.observed_at.desc()).limit(100).all()
    return [
        ObservationOut(
            id=o.id,
            project_id=o.project_id,
            zone_id=o.zone_id,
            zone_name=zone_map.get(o.zone_id) if o.zone_id else None,
            work_package_id=o.work_package_id,
            evidence_id=o.evidence_id,
            observation_type=o.observation_type,
            description=o.description,
            confidence=o.confidence,
            review_status=o.review_status,
            created_by_agent=o.created_by_agent,
            is_synthetic_demo=o.is_synthetic_demo,
            observed_at=o.observed_at,
        )
        for o in rows
    ]


@router.post("/{project_id}/site-diary", response_model=ObservationOut, status_code=status.HTTP_201_CREATED)
def add_site_diary_entry(
    project_id: str,
    payload: dict,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    desc = (payload.get("description") or "").strip()
    if len(desc) < 5:
        raise HTTPException(status_code=400, detail="Description must be at least 5 characters")
    zone_id = payload.get("zone_id") or None
    obs_type = payload.get("observation_type") or "work_activity"
    obs = Observation(
        project_id=project_id,
        zone_id=zone_id,
        observation_type=obs_type,
        description=desc,
        confidence=1.0,
        review_status="confirmed",
        created_by_agent="user_entered",
        is_synthetic_demo=False,
    )
    db.add(obs)
    record_audit_log(db, current_user.organisation_id, current_user.id, "site_diary.create", "observation", obs.id)
    db.commit()
    db.refresh(obs)
    zone_name = None
    if zone_id:
        z = db.query(Zone).filter(Zone.id == zone_id).first()
        zone_name = z.name if z else None
    return ObservationOut(
        id=obs.id,
        project_id=obs.project_id,
        zone_id=obs.zone_id,
        zone_name=zone_name,
        work_package_id=obs.work_package_id,
        evidence_id=obs.evidence_id,
        observation_type=obs.observation_type,
        description=obs.description,
        confidence=obs.confidence,
        review_status=obs.review_status,
        created_by_agent=obs.created_by_agent,
        is_synthetic_demo=obs.is_synthetic_demo,
        observed_at=obs.observed_at,
    )


@router.post("/{project_id}/knowledge/search", response_model=list[KnowledgePassageOut])
def search_project_knowledge(
    project_id: str,
    payload: KnowledgeSearchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    results = retrieve_knowledge(
        db=db,
        project_id=project_id,
        query=payload.query,
        top_k=payload.top_k,
        zone_id=payload.zone_id,
        include_superseded=payload.include_superseded,
    )
    return [KnowledgePassageOut(**r) for r in results]
