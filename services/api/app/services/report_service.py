import io
from datetime import date, datetime, timezone
from typing import Any
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from app.db.models import (
    Finding,
    MaterialItem,
    MaterialTransaction,
    Milestone,
    Observation,
    Project,
    Report,
    Site,
    Zone,
)
from app.services.construction_logic import calculate_material_stock, calculate_schedule_variance
from app.storage.storage_client import get_storage


def generate_project_report_pdf(
    db: Session,
    project: Project,
    user_id: str | None,
    title: str,
    period_start: date,
    period_end: date,
) -> Report:
    """Generate an evidence-linked PDF report from persisted database records."""
    sites = db.query(Site).filter(Site.project_id == project.id).all()
    site_ids = [s.id for s in sites]
    zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
    zone_map = {z.id: f"{z.code} - {z.name}" for z in zones}

    milestones = db.query(Milestone).filter(Milestone.project_id == project.id).order_by(Milestone.task_code).all()
    confirmed_findings = (
        db.query(Finding)
        .filter(Finding.project_id == project.id, Finding.status == "confirmed")
        .order_by(Finding.created_at.desc())
        .all()
    )
    pending_findings = (
        db.query(Finding)
        .filter(Finding.project_id == project.id, Finding.status.in_(["pending_review", "needs_follow_up"]))
        .order_by(Finding.created_at.desc())
        .all()
    )
    observations = (
        db.query(Observation)
        .filter(Observation.project_id == project.id, Observation.review_status == "confirmed")
        .order_by(Observation.observed_at.desc())
        .limit(20)
        .all()
    )
    material_items = db.query(MaterialItem).filter(MaterialItem.project_id == project.id).all()

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, rightMargin=36, leftMargin=36, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()
    story: list[Any] = []

    story.append(Paragraph(f"<b>SiteSense — {title}</b>", styles["Title"]))
    story.append(Paragraph(
        f"Project: <b>{project.name}</b> ({project.code}) | Period: {period_start} to {period_end}",
        styles["Normal"],
    ))
    story.append(Paragraph(
        f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')} | "
        "<i>Advisory intelligence only — not a certified structural or safety inspection.</i>",
        styles["Italic"],
    ))
    story.append(Spacer(1, 14))

    # Executive Summary
    story.append(Paragraph("<b>1. Executive Summary</b>", styles["Heading2"]))
    completed_count = sum(1 for m in milestones if m.status == "completed_confirmed")
    delayed_count = sum(1 for m in milestones if m.status == "delayed")
    story.append(Paragraph(
        f"Total Milestones: {len(milestones)} | Completed (Confirmed): {completed_count} | "
        f"Delayed: {delayed_count} | Confirmed Findings: {len(confirmed_findings)} | "
        f"Pending / Follow-up Items: {len(pending_findings)}",
        styles["Normal"],
    ))
    story.append(Spacer(1, 10))

    # Milestone Progress Table
    story.append(Paragraph("<b>2. Baseline vs Observed Milestones</b>", styles["Heading2"]))
    ms_rows = [["Code", "Milestone", "Zone", "Planned Finish", "Status", "Variance (d)"]]
    for m in milestones[:20]:
        var_days, is_est = calculate_schedule_variance(m.planned_finish, m.actual_finish)
        var_str = f"{var_days:+d}{'*' if is_est else ''}" if var_days is not None else "N/A"
        ms_rows.append([
            m.task_code,
            m.name[:32],
            zone_map.get(m.zone_id, "-")[:20] if m.zone_id else "-",
            str(m.planned_finish or "-"),
            m.status,
            var_str,
        ])
    t = Table(ms_rows, colWidths=[45, 145, 95, 70, 95, 65])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
    ]))
    story.append(t)
    story.append(Paragraph("<i>* Estimated variance against current date (no actual finish recorded).</i>", styles["Italic"]))
    story.append(Spacer(1, 12))

    # Confirmed Findings & Risks
    story.append(Paragraph("<b>3. Confirmed Findings & Risks</b>", styles["Heading2"]))
    if not confirmed_findings:
        story.append(Paragraph("No confirmed findings in this reporting period.", styles["Normal"]))
    else:
        for f in confirmed_findings[:15]:
            refs = ", ".join(r.get("source_filename", r.get("evidence_id", "")) for r in (f.source_refs_json or []))
            story.append(Paragraph(
                f"• <b>[{f.severity.upper()}] {f.title}</b> ({f.finding_type}) — {f.description} "
                f"<i>[Evidence: {refs or 'Schedule/BOQ record'}]</i>",
                styles["Normal"],
            ))
            story.append(Spacer(1, 4))
    story.append(Spacer(1, 10))

    # Materials Summary
    story.append(Paragraph("<b>4. Materials & BOQ Stock Summary</b>", styles["Heading2"]))
    mat_rows = [["Code", "Material", "Unit", "Planned", "Available", "Shortage", "Status"]]
    for item in material_items:
        txs = db.query(MaterialTransaction).filter(MaterialTransaction.material_item_id == item.id).all()
        opening = sum(tx.quantity for tx in txs if tx.transaction_type == "opening")
        received = sum(tx.quantity for tx in txs if tx.transaction_type == "received")
        issued = sum(tx.quantity for tx in txs if tx.transaction_type == "issued")
        calc = calculate_material_stock(item.planned_quantity, opening, received, issued)
        mat_rows.append([
            item.item_code,
            item.name[:28],
            item.unit,
            f"{item.planned_quantity:.1f}",
            f"{calc['available_stock']:.1f}" if calc["available_stock"] is not None else "N/A",
            f"{calc['shortage_quantity']:.1f}" if calc["shortage_quantity"] is not None else "N/A",
            calc["status"],
        ])
    mt = Table(mat_rows, colWidths=[55, 145, 45, 65, 65, 65, 75])
    mt.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
    ]))
    story.append(mt)
    story.append(Spacer(1, 10))

    # Confirmed Site Diary Observations
    story.append(Paragraph("<b>5. Confirmed Site Diary Observations</b>", styles["Heading2"]))
    if not observations:
        story.append(Paragraph("No confirmed site diary observations recorded.", styles["Normal"]))
    else:
        for obs in observations[:10]:
            story.append(Paragraph(
                f"• [{obs.observed_at.strftime('%Y-%m-%d')}] ({obs.observation_type}) {obs.description}",
                styles["Normal"],
            ))

    doc.build(story)
    pdf_bytes = buf.getvalue()

    report_id_key = f"reports/{project.id}/{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.pdf"
    storage = get_storage()
    storage.put_bytes(report_id_key, pdf_bytes, content_type="application/pdf")

    report = Report(
        project_id=project.id,
        created_by=user_id,
        title=title,
        period_start=period_start,
        period_end=period_end,
        storage_key=report_id_key,
        summary_json={
            "total_milestones": len(milestones),
            "completed_confirmed": completed_count,
            "delayed": delayed_count,
            "confirmed_findings": len(confirmed_findings),
            "pending_findings": len(pending_findings),
        },
        status="generated",
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report
