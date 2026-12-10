from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.core.security import WRITE_ROLES, get_current_user, require_roles, verify_project_access
from app.db.models import Report, User
from app.db.session import get_db
from app.schemas.finding import ReportCreateRequest, ReportOut
from app.services.audit_service import record_audit_log
from app.services.report_service import generate_project_report_pdf
from app.storage.storage_client import get_storage

router = APIRouter(tags=["reports"])


@router.post("/projects/{project_id}/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(
    project_id: str,
    payload: ReportCreateRequest,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    project = verify_project_access(db, project_id, current_user)
    report = generate_project_report_pdf(
        db=db,
        project=project,
        user_id=current_user.id,
        title=payload.title,
        period_start=payload.period_start,
        period_end=payload.period_end,
    )
    record_audit_log(db, current_user.organisation_id, current_user.id, "report.create", "report", report.id)
    db.commit()
    return ReportOut(
        id=report.id,
        project_id=report.project_id,
        title=report.title,
        period_start=report.period_start,
        period_end=report.period_end,
        status=report.status,
        summary_json=report.summary_json,
        created_at=report.created_at,
    )


@router.get("/projects/{project_id}/reports", response_model=list[ReportOut])
def list_reports(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    rows = db.query(Report).filter(Report.project_id == project_id).order_by(Report.created_at.desc()).all()
    return [
        ReportOut(
            id=r.id,
            project_id=r.project_id,
            title=r.title,
            period_start=r.period_start,
            period_end=r.period_end,
            status=r.status,
            summary_json=r.summary_json,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/reports/{report_id}/download")
def download_report(
    report_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report or not report.storage_key:
        raise HTTPException(status_code=404, detail="Report not found")
    verify_project_access(db, report.project_id, current_user)
    storage = get_storage()
    pdf_bytes = storage.get_bytes(report.storage_key)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="sitesense_report_{report.id[:8]}.pdf"'},
    )
