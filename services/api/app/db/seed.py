import io
from datetime import date, datetime, timedelta, timezone
from PIL import Image, ImageDraw
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.db.models import (
    Document,
    Evidence,
    EvidenceExtraction,
    Finding,
    MaterialItem,
    MaterialTransaction,
    Membership,
    Milestone,
    MilestoneDependency,
    Observation,
    Organisation,
    Project,
    Site,
    User,
    WorkPackage,
    Zone,
)
from app.db.session import Base, SessionLocal, engine
from app.ingestion.media import process_image_bytes
from app.ingestion.validator import compute_sha256
from app.storage.storage_client import get_storage


def _make_synthetic_site_photo(label: str, bg_color: tuple[int, int, int]) -> bytes:
    img = Image.new("RGB", (800, 500), color=bg_color)
    draw = ImageDraw.Draw(img)
    draw.rectangle([40, 40, 760, 460], outline=(255, 255, 255), width=3)
    draw.text((70, 80), f"SYNTHETIC DEMO IMAGE - {label}", fill=(255, 255, 255))
    draw.text((70, 130), "Riverside Residential Complex (Demo Data)", fill=(220, 230, 240))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return buf.getvalue()


def seed_demo_data(db: Session) -> dict:
    existing_org = db.query(Organisation).filter(Organisation.name == "Riverside Builders Demo Org").first()
    if existing_org:
        return {"status": "already_seeded", "organisation_id": existing_org.id}

    org = Organisation(name="Riverside Builders Demo Org")
    db.add(org)
    db.flush()

    demo_pw = hash_password("SiteSenseDemo!2026")
    pm = User(organisation_id=org.id, name="Aarav Mehta (PM)", email="pm@sitesense.demo", password_hash=demo_pw)
    eng = User(organisation_id=org.id, name="Elena Rostova (Site Eng)", email="engineer@sitesense.demo", password_hash=demo_pw)
    safety = User(organisation_id=org.id, name="Marcus Vance (Safety)", email="safety@sitesense.demo", password_hash=demo_pw)
    db.add_all([pm, eng, safety])
    db.flush()

    db.add_all([
        Membership(user_id=pm.id, organisation_id=org.id, role="project_manager"),
        Membership(user_id=eng.id, organisation_id=org.id, role="site_engineer"),
        Membership(user_id=safety.id, organisation_id=org.id, role="reviewer"),
    ])

    today = date.today()
    project = Project(
        organisation_id=org.id,
        name="Riverside Residential Complex",
        code="RRC-2026",
        location_text="Plot 14, Riverside District (Synthetic Demo)",
        description="Two-tower residential development (synthetic demo project for SiteSense).",
        start_date=today - timedelta(days=60),
        target_end_date=today + timedelta(days=180),
        status="active",
    )
    db.add(project)
    db.flush()

    site = Site(project_id=project.id, name="Main Site — Towers A & B", address_text="Riverside Plot 14")
    db.add(site)
    db.flush()

    zones_spec = [
        ("TA-F1-W", "Tower A / Floor 1 / West Wing"),
        ("TA-F2-E", "Tower A / Floor 2 / East Wing"),
        ("TA-F2-W", "Tower A / Floor 2 / West Wing"),
        ("TB-F1-N", "Tower B / Floor 1 / North Wing"),
        ("TB-F2-S", "Tower B / Floor 2 / South Wing"),
        ("SITE-YARD", "Central Material Yard & Batching"),
    ]
    zones: dict[str, Zone] = {}
    for code, name in zones_spec:
        z = Zone(site_id=site.id, code=code, name=name)
        db.add(z)
        zones[code] = z
    db.flush()

    wp_block = WorkPackage(
        project_id=project.id,
        zone_id=zones["TA-F2-E"].id,
        code="WP-BLK-02",
        name="Internal Blockwork — Tower A Floor 2",
        boq_reference="BOQ-04.02",
    )
    db.add(wp_block)
    db.flush()

    ms_specs = [
        ("M01", "Site Mobilisation & Hoarding", "SITE-YARD", -60, -50, -50, "completed_confirmed", []),
        ("M02", "Tower A Foundation & Pile Caps", "TA-F1-W", -49, -30, -29, "completed_confirmed", ["M01"]),
        ("M03", "Tower A Ground Slab Pour", "TA-F1-W", -28, -18, -17, "completed_confirmed", ["M02"]),
        ("M04", "Tower A Floor 1 Columns & Slab", "TA-F1-W", -17, -5, -4, "completed_confirmed", ["M03"]),
        ("M05", "Tower A Floor 2 Structural Frame", "TA-F2-E", -4, 6, None, "in_progress", ["M04"]),
        ("M06", "Tower A Floor 2 East Wing Blockwork", "TA-F2-E", -2, -1, None, "delayed", ["M04"]),
        ("M07", "Tower A Floor 2 West Wing Blockwork", "TA-F2-W", 2, 12, None, "not_started", ["M05"]),
        ("M08", "Tower A MEP First Fix — Floor 2", "TA-F2-E", 5, 16, None, "at_risk", ["M06"]),
        ("M09", "Tower B Excavation & Piling", "TB-F1-N", -45, -25, -24, "completed_confirmed", ["M01"]),
        ("M10", "Tower B Floor 1 Columns & Slab", "TB-F1-N", -23, -8, None, "delayed", ["M09"]),
        ("M11", "Tower B Floor 2 Formwork", "TB-F2-S", -7, 8, None, "at_risk", ["M10"]),
        ("M12", "Tower B External Masonry", "TB-F2-S", 9, 24, None, "not_started", ["M11"]),
        ("M13", "External Facade & Waterproofing Prep", "TA-F2-W", 17, 35, None, "not_started", ["M07", "M08"]),
    ]
    ms_map: dict[str, Milestone] = {}
    for code, name, zcode, s_off, f_off, act_off, status, preds in ms_specs:
        m = Milestone(
            project_id=project.id,
            zone_id=zones[zcode].id,
            task_code=code,
            name=name,
            planned_start=today + timedelta(days=s_off),
            planned_finish=today + timedelta(days=f_off),
            actual_finish=(today + timedelta(days=act_off)) if act_off is not None else None,
            status=status,
            weight=1.0,
        )
        db.add(m)
        ms_map[code] = m
    db.flush()

    for code, _, _, _, _, _, _, preds in ms_specs:
        for p in preds:
            db.add(MilestoneDependency(milestone_id=ms_map[code].id, predecessor_milestone_id=ms_map[p].id))

    # Materials BOQ + transactions
    materials_spec = [
        ("MAT-CEM", "OPC 53 Grade Cement", "bags", 500.0, 180.0, 120.0, 110.0),   # available=190, shortage=310
        ("MAT-STL", "TMT Reinforcement Steel (Fe500D)", "tons", 45.0, 20.0, 30.0, 12.0),  # available=38, shortage=7
        ("MAT-BLK", "AAC Concrete Blocks (200mm)", "units", 4000.0, 2500.0, 2000.0, 400.0),  # adequate
        ("MAT-SND", "Washed River Sand", "m3", 120.0, 50.0, 80.0, 25.0),  # adequate
        ("MAT-TIL", "Ceramic Floor Tiles (600x600)", "sqm", 800.0, 0.0, 850.0, 0.0),  # adequate
    ]
    for code, name, unit, planned, opening, received, issued in materials_spec:
        mi = MaterialItem(project_id=project.id, item_code=code, name=name, unit=unit, planned_quantity=planned)
        db.add(mi)
        db.flush()
        db.add_all([
            MaterialTransaction(project_id=project.id, material_item_id=mi.id, transaction_type="opening", quantity=opening, transaction_date=today - timedelta(days=30), reference="OPEN-01"),
            MaterialTransaction(project_id=project.id, material_item_id=mi.id, transaction_type="received", quantity=received, transaction_date=today - timedelta(days=10), reference="GRN-104"),
            MaterialTransaction(project_id=project.id, material_item_id=mi.id, transaction_type="issued", quantity=issued, transaction_date=today - timedelta(days=3), reference="ISS-219"),
        ])

    # Two revisions of a sample specification document
    doc_r1 = Document(
        project_id=project.id,
        uploaded_by=pm.id,
        filename="TowerA_Blockwork_Spec.pdf",
        mime_type="application/pdf",
        storage_key=f"docs/{project.id}/spec_rev1.pdf",
        sha256=compute_sha256(b"Synthetic Spec Rev 1"),
        document_type="specification",
        revision="Rev 1",
        approval_status="superseded",
        zone_id=zones["TA-F2-E"].id,
    )
    doc_r2 = Document(
        project_id=project.id,
        uploaded_by=pm.id,
        filename="TowerA_Blockwork_Spec.pdf",
        mime_type="application/pdf",
        storage_key=f"docs/{project.id}/spec_rev2.pdf",
        sha256=compute_sha256(b"Synthetic Spec Rev 2"),
        document_type="specification",
        revision="Rev 2",
        approval_status="approved",
        zone_id=zones["TA-F2-E"].id,
    )
    db.add_all([doc_r1, doc_r2])
    db.flush()

    # Sample site evidence (synthetic images + voice note transcripts)
    storage = get_storage()
    photo_specs = [
        ("TA_F2_East_Blockwork_01.jpg", "TA-F2-E", "Tower A Floor 2 East Blockwork", (45, 78, 108), -5),
        ("TA_F2_East_Blockwork_02.jpg", "TA-F2-E", "Tower A Floor 2 East Mortar & Blocks", (58, 92, 120), -1),
        ("TB_F1_North_Columns.jpg", "TB-F1-N", "Tower B Floor 1 Column Rebar", (72, 85, 98), -2),
        ("Site_Yard_Cement_Store.jpg", "SITE-YARD", "Site Yard Cement Storage", (90, 75, 65), -1),
    ]
    created_ev: list[Evidence] = []
    for fname, zcode, label, color, day_off in photo_specs:
        raw_img = _make_synthetic_site_photo(label, color)
        proc = process_image_bytes(raw_img)
        sha = compute_sha256(raw_img)
        skey = f"evidence/{project.id}/{fname}"
        wkey = f"evidence/{project.id}/work_{fname}"
        tkey = f"evidence/{project.id}/thumb_{fname}"
        storage.put_bytes(skey, raw_img, "image/jpeg")
        storage.put_bytes(wkey, proc["working_bytes"], "image/jpeg")
        storage.put_bytes(tkey, proc["thumbnail_bytes"], "image/jpeg")
        ev = Evidence(
            project_id=project.id,
            zone_id=zones[zcode].id,
            evidence_type="image",
            filename=fname,
            mime_type="image/jpeg",
            capture_time=datetime.now(timezone.utc) + timedelta(days=day_off),
            storage_key=skey,
            working_key=wkey,
            thumbnail_key=tkey,
            sha256=sha,
            metadata_json={"synthetic_demo": True, "width": proc["width"], "height": proc["height"]},
            uploaded_by=eng.id,
        )
        db.add(ev)
        created_ev.append(ev)
    db.flush()

    # Voice note evidence + transcript extraction
    voice_ev = Evidence(
        project_id=project.id,
        zone_id=zones["TA-F2-E"].id,
        evidence_type="audio",
        filename="SiteNote_TowerA_F2_East.wav",
        mime_type="audio/wav",
        capture_time=datetime.now(timezone.utc) - timedelta(hours=6),
        storage_key=f"evidence/{project.id}/SiteNote_TowerA_F2_East.wav",
        sha256=compute_sha256(b"SYNTHETIC_AUDIO_DEMO"),
        metadata_json={"synthetic_demo": True},
        uploaded_by=eng.id,
    )
    db.add(voice_ev)
    db.flush()
    db.add(
        EvidenceExtraction(
            evidence_id=voice_ev.id,
            extraction_type="speech_to_text",
            model_id="whisper-large-v3-turbo",
            prompt_version="demo_seed",
            raw_output_json={"text": "Second floor east wing blockwork is nearly complete, but delivery of cement bags is delayed."},
            parsed_output_json={
                "summary": "Tower A Floor 2 East Wing blockwork progressing; cement bag delivery delayed.",
                "zone_candidate": "Tower A / Floor 2 / East Wing",
                "material_mentions": ["cement bags"],
                "potential_issues": ["Cement bag delivery delayed"],
            },
            status="completed",
        )
    )

    # Seeded observations & findings (marked synthetic_demo=True)
    db.add_all([
        Observation(
            project_id=project.id,
            zone_id=zones["TA-F2-E"].id,
            work_package_id=wp_block.id,
            evidence_id=created_ev[1].id,
            observation_type="work_activity",
            description="[Demo] AAC blockwork courses visible along East Wing corridor wall; mortar mixing station active.",
            confidence=0.86,
            review_status="confirmed",
            created_by_agent="vision_node",
            is_synthetic_demo=True,
        ),
        Observation(
            project_id=project.id,
            zone_id=zones["TB-F1-N"].id,
            evidence_id=created_ev[2].id,
            observation_type="potential_safety_concern",
            description="[Demo] Exposed vertical rebar starter bars visible without protective end caps near walkway.",
            confidence=0.79,
            review_status="pending_review",
            created_by_agent="vision_node",
            is_synthetic_demo=True,
        ),
    ])

    db.add_all([
        Finding(
            project_id=project.id,
            zone_id=zones["TA-F2-E"].id,
            finding_type="risk",
            severity="high",
            score=72,
            title="[Demo] Schedule & cement supply risk on M06: Tower A F2 East Blockwork",
            description="Milestone M06 is past planned finish while OPC 53 Cement shows a 310-bag BOQ shortfall.",
            confidence=0.88,
            status="confirmed",
            source_refs_json=[{"evidence_id": voice_ev.id, "source_filename": voice_ev.filename, "source_type": "audio"}],
            factors_json=["Schedule variance: behind planned finish (+20 pts)", "Material shortage signal: 62% shortfall (+12 pts)"],
            proposed_action="Expedite cement PO delivery and confirm M06 completion before starting M08 MEP First Fix.",
            is_synthetic_demo=True,
        ),
        Finding(
            project_id=project.id,
            zone_id=zones["TB-F1-N"].id,
            finding_type="safety",
            severity="high",
            score=68,
            title="[Demo] Uncapped vertical rebar starter bars near Tower B walkway",
            description="Site photograph indicates exposed rebar starter bars without visible safety caps. Human safety inspection required.",
            confidence=0.79,
            status="pending_review",
            source_refs_json=[{"evidence_id": created_ev[2].id, "source_filename": created_ev[2].filename, "source_type": "image"}],
            factors_json=["Observed in site photograph", "High-traffic access corridor"],
            proposed_action="Safety Officer to inspect Tower B Floor 1 North Wing and install rebar caps if confirmed.",
            is_synthetic_demo=True,
        ),
        Finding(
            project_id=project.id,
            zone_id=zones["SITE-YARD"].id,
            finding_type="material",
            severity="medium",
            score=54,
            title="[Demo] OPC 53 Cement stock below planned BOQ requirement",
            description="Available stock is 190 bags against 500 bags planned (310 bags shortfall).",
            confidence=0.95,
            status="confirmed",
            source_refs_json=[{"evidence_id": created_ev[3].id, "source_filename": created_ev[3].filename, "source_type": "image"}],
            factors_json=["Deterministic BOQ stock calculation: 180 + 120 - 110 = 190 bags"],
            proposed_action="Issue purchase order for 350 bags OPC 53 Cement.",
            is_synthetic_demo=True,
        ),
        Finding(
            project_id=project.id,
            zone_id=zones["TA-F2-E"].id,
            finding_type="quality",
            severity="medium",
            score=45,
            title="[Demo] Verify mortar joint curing & specification Rev 2 compliance",
            description="Tower A Blockwork Spec was updated to Rev 2; confirm site crew is using updated mortar mix ratio.",
            confidence=0.74,
            status="needs_follow_up",
            source_refs_json=[{"evidence_id": created_ev[0].id, "source_filename": created_ev[0].filename, "source_type": "image"}],
            factors_json=["Document revision updated from Rev 1 to Rev 2"],
            proposed_action="Site Engineer to verify Rev 2 specification sign-off on site.",
            is_synthetic_demo=True,
        ),
        Finding(
            project_id=project.id,
            zone_id=zones["TB-F1-N"].id,
            finding_type="progress",
            severity="high",
            score=65,
            title="[Demo] M10 Tower B Floor 1 Columns & Slab delayed (blocks M11)",
            description="Milestone M10 is 8 days behind planned finish and blocks M11 Tower B Floor 2 Formwork.",
            confidence=0.91,
            status="pending_review",
            source_refs_json=[{"evidence_id": created_ev[2].id, "source_filename": created_ev[2].filename, "source_type": "image"}],
            factors_json=["Schedule variance: 8 days behind planned finish (+30 pts)", "Predecessor blockage (+10 pts)"],
            proposed_action="Review formwork crew allocation for Tower B.",
            is_synthetic_demo=True,
        ),
    ])

    db.commit()
    return {"status": "seeded", "organisation_id": org.id, "project_id": project.id}


if __name__ == "__main__":
    Base.metadata.create_all(bind=engine)
    session = SessionLocal()
    try:
        result = seed_demo_data(session)
        print(result)
    finally:
        session.close()
