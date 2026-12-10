from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.ai.rag.retriever import index_document_chunks, mark_superseded_revisions
from app.core.config import get_settings
from app.core.security import WRITE_ROLES, get_current_user, require_roles, verify_project_access
from app.db.models import Document, Evidence, EvidenceExtraction, KnowledgeChunk, Site, User, Zone
from app.db.session import get_db
from app.ingestion.documents import extract_document_segments
from app.ingestion.media import process_image_bytes
from app.ingestion.validator import validate_upload
from app.schemas.common import PaginatedResponse
from app.schemas.evidence import DocumentConfirmRequest, DocumentOut, EvidenceOut
from app.services.audit_service import record_audit_log
from app.storage.storage_client import get_storage

router = APIRouter(tags=["evidence"])


def _evidence_to_out(db: Session, ev: Evidence, zone_map: dict[str, str]) -> EvidenceOut:
    exts = (
        db.query(EvidenceExtraction)
        .filter(EvidenceExtraction.evidence_id == ev.id)
        .order_by(EvidenceExtraction.created_at.desc())
        .all()
    )
    return EvidenceOut(
        id=ev.id,
        project_id=ev.project_id,
        zone_id=ev.zone_id,
        zone_name=zone_map.get(ev.zone_id) if ev.zone_id else None,
        document_id=ev.document_id,
        evidence_type=ev.evidence_type,
        filename=ev.filename,
        mime_type=ev.mime_type,
        capture_time=ev.capture_time,
        sha256=ev.sha256,
        metadata_json=ev.metadata_json,
        uploaded_by=ev.uploaded_by,
        created_at=ev.created_at,
        has_thumbnail=bool(ev.thumbnail_key),
        extractions=[
            {
                "id": ex.id,
                "extraction_type": ex.extraction_type,
                "model_id": ex.model_id,
                "status": ex.status,
                "parsed_output": ex.parsed_output_json,
            }
            for ex in exts
        ],
    )


@router.post("/projects/{project_id}/evidence/upload", response_model=EvidenceOut, status_code=status.HTTP_201_CREATED)
async def upload_evidence(
    project_id: str,
    file: UploadFile = File(...),
    zone_id: str | None = Form(default=None),
    capture_time: str | None = Form(default=None),
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    settings = get_settings()
    raw = await file.read()
    ev_type, mime_type, sha256 = validate_upload(file.filename or "upload", raw, settings.max_upload_bytes)

    # Duplicate upload detection
    existing = (
        db.query(Evidence)
        .filter(Evidence.project_id == project_id, Evidence.sha256 == sha256, Evidence.is_deleted.is_(False))
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Duplicate upload detected (matches existing evidence '{existing.filename}')",
        )

    storage = get_storage()
    base_key = f"evidence/{project_id}/{sha256[:12]}_{file.filename}"
    storage.put_bytes(base_key, raw, content_type=mime_type)

    working_key = None
    thumb_key = None
    meta: dict = {"size_bytes": len(raw)}

    if ev_type == "image":
        proc = process_image_bytes(raw)
        working_key = f"evidence/{project_id}/work_{sha256[:12]}.jpg"
        thumb_key = f"evidence/{project_id}/thumb_{sha256[:12]}.jpg"
        storage.put_bytes(working_key, proc["working_bytes"], content_type="image/jpeg")
        storage.put_bytes(thumb_key, proc["thumbnail_bytes"], content_type="image/jpeg")
        meta.update({"width": proc["width"], "height": proc["height"], "phash": proc["phash"], "exif": proc["exif"]})

    parsed_capture = datetime.now(timezone.utc)
    if capture_time:
        try:
            parsed_capture = datetime.fromisoformat(capture_time)
        except ValueError:
            pass

    ev = Evidence(
        project_id=project_id,
        zone_id=zone_id or None,
        evidence_type=ev_type,
        filename=file.filename or "upload",
        mime_type=mime_type,
        capture_time=parsed_capture,
        storage_key=base_key,
        working_key=working_key,
        thumbnail_key=thumb_key,
        sha256=sha256,
        metadata_json=meta,
        uploaded_by=current_user.id,
    )
    db.add(ev)
    record_audit_log(db, current_user.organisation_id, current_user.id, "evidence.upload", "evidence", ev.id)
    db.commit()
    db.refresh(ev)

    return _evidence_to_out(db, ev, {})


@router.get("/projects/{project_id}/evidence", response_model=PaginatedResponse[EvidenceOut])
def list_evidence(
    project_id: str,
    zone_id: str | None = None,
    evidence_type: str | None = None,
    page: int = 1,
    page_size: int = 24,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    site_ids = [s.id for s in db.query(Site.id).filter(Site.project_id == project_id).all()]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: z.name for z in zones}

    q = db.query(Evidence).filter(Evidence.project_id == project_id, Evidence.is_deleted.is_(False))
    if zone_id:
        q = q.filter(Evidence.zone_id == zone_id)
    if evidence_type:
        q = q.filter(Evidence.evidence_type == evidence_type)

    total = q.count()
    items = (
        q.order_by(Evidence.created_at.desc())
        .offset((max(1, page) - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return PaginatedResponse(
        items=[_evidence_to_out(db, ev, zone_map) for ev in items],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/evidence/{evidence_id}", response_model=EvidenceOut)
def get_evidence(
    evidence_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(Evidence).filter(Evidence.id == evidence_id, Evidence.is_deleted.is_(False)).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found")
    verify_project_access(db, ev.project_id, current_user)
    return _evidence_to_out(db, ev, {})


@router.get("/evidence/{evidence_id}/file")
def download_evidence_file(
    evidence_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(Evidence).filter(Evidence.id == evidence_id, Evidence.is_deleted.is_(False)).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found")
    verify_project_access(db, ev.project_id, current_user)
    storage = get_storage()
    data = storage.get_bytes(ev.storage_key)
    return Response(content=data, media_type=ev.mime_type)


@router.get("/evidence/{evidence_id}/thumbnail")
def get_evidence_thumbnail(
    evidence_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(Evidence).filter(Evidence.id == evidence_id, Evidence.is_deleted.is_(False)).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found")
    verify_project_access(db, ev.project_id, current_user)
    key = ev.thumbnail_key or ev.storage_key
    storage = get_storage()
    data = storage.get_bytes(key)
    return Response(content=data, media_type="image/jpeg" if ev.thumbnail_key else ev.mime_type)


@router.delete("/evidence/{evidence_id}")
def delete_evidence(
    evidence_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ev = db.query(Evidence).filter(Evidence.id == evidence_id, Evidence.is_deleted.is_(False)).first()
    if not ev:
        raise HTTPException(status_code=404, detail="Evidence not found")
    verify_project_access(db, ev.project_id, current_user)
    role = getattr(current_user, "_active_role", "viewer")
    if role != "admin" and ev.uploaded_by != current_user.id:
        raise HTTPException(status_code=403, detail="Only admin or uploader can delete evidence")
    ev.is_deleted = True
    record_audit_log(db, current_user.organisation_id, current_user.id, "evidence.delete", "evidence", ev.id)
    db.commit()
    return {"status": "deleted"}


@router.post("/projects/{project_id}/documents/upload", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    project_id: str,
    file: UploadFile = File(...),
    document_type: str = Form(default="specification"),
    revision: str = Form(default="Rev 1"),
    zone_id: str | None = Form(default=None),
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    settings = get_settings()
    raw = await file.read()
    ev_type, mime_type, sha256 = validate_upload(file.filename or "doc.pdf", raw, settings.max_upload_bytes)
    if ev_type != "document":
        raise HTTPException(status_code=400, detail="Only PDF, CSV, XLSX, or DOCX documents are accepted here")

    storage = get_storage()
    key = f"documents/{project_id}/{sha256[:12]}_{file.filename}"
    storage.put_bytes(key, raw, content_type=mime_type)

    doc = Document(
        project_id=project_id,
        uploaded_by=current_user.id,
        filename=file.filename or "document",
        mime_type=mime_type,
        storage_key=key,
        sha256=sha256,
        document_type=document_type,
        revision=revision,
        approval_status="pending_confirmation",
        zone_id=zone_id or None,
    )
    db.add(doc)
    record_audit_log(db, current_user.organisation_id, current_user.id, "document.upload", "document", doc.id)
    db.commit()
    db.refresh(doc)
    return DocumentOut(
        id=doc.id,
        project_id=doc.project_id,
        filename=doc.filename,
        mime_type=doc.mime_type,
        sha256=doc.sha256,
        document_type=doc.document_type,
        revision=doc.revision,
        approval_status=doc.approval_status,
        zone_id=doc.zone_id,
        created_at=doc.created_at,
        chunks_count=0,
    )


@router.get("/projects/{project_id}/documents", response_model=list[DocumentOut])
def list_documents(
    project_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    verify_project_access(db, project_id, current_user)
    docs = db.query(Document).filter(Document.project_id == project_id).order_by(Document.created_at.desc()).all()
    out: list[DocumentOut] = []
    for d in docs:
        chunks_cnt = db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == d.id).count()
        out.append(
            DocumentOut(
                id=d.id,
                project_id=d.project_id,
                filename=d.filename,
                mime_type=d.mime_type,
                sha256=d.sha256,
                document_type=d.document_type,
                revision=d.revision,
                approval_status=d.approval_status,
                zone_id=d.zone_id,
                created_at=d.created_at,
                chunks_count=chunks_cnt,
            )
        )
    return out


@router.post("/documents/{document_id}/confirm", response_model=DocumentOut)
def confirm_document(
    document_id: str,
    payload: DocumentConfirmRequest,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    verify_project_access(db, doc.project_id, current_user)

    if payload.document_type:
        doc.document_type = payload.document_type
    if payload.revision:
        doc.revision = payload.revision
    if payload.zone_id is not None:
        doc.zone_id = payload.zone_id or None
    doc.approval_status = payload.approval_status
    if doc.approval_status == "approved":
        mark_superseded_revisions(db, doc.project_id, doc)
        db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == doc.id).update({"is_active": True})

    db.commit()
    db.refresh(doc)
    chunks_cnt = db.query(KnowledgeChunk).filter(KnowledgeChunk.document_id == doc.id).count()
    return DocumentOut(
        id=doc.id,
        project_id=doc.project_id,
        filename=doc.filename,
        mime_type=doc.mime_type,
        sha256=doc.sha256,
        document_type=doc.document_type,
        revision=doc.revision,
        approval_status=doc.approval_status,
        zone_id=doc.zone_id,
        created_at=doc.created_at,
        chunks_count=chunks_cnt,
    )


@router.post("/documents/{document_id}/index")
def index_document(
    document_id: str,
    current_user: User = Depends(require_roles(WRITE_ROLES)),
    db: Session = Depends(get_db),
):
    doc = db.query(Document).filter(Document.id == document_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    verify_project_access(db, doc.project_id, current_user)

    storage = get_storage()
    raw = storage.get_bytes(doc.storage_key)
    segments = extract_document_segments(doc.filename, doc.mime_type, raw)
    indexed = index_document_chunks(db, doc, segments)
    record_audit_log(db, current_user.organisation_id, current_user.id, "document.index", "document", doc.id)
    db.commit()
    return {"document_id": doc.id, "segments_extracted": len(segments), "chunks_indexed": indexed}
