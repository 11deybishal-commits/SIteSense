import io
import os
import tempfile
import pytest
from fastapi.testclient import TestClient
from PIL import Image

# Configure isolated test SQLite DB & local storage before importing app
_tmp_dir = tempfile.mkdtemp(prefix="sitesense_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_dir}/test.db"
os.environ["STORAGE_BACKEND"] = "local"
os.environ["LOCAL_STORAGE_DIR"] = f"{_tmp_dir}/storage"
os.environ["QUEUE_BACKEND"] = "inline"

from app.ai.graphs.sitesense_graph import run_sitesense_workflow  # noqa: E402
from app.ai.providers.gemini_provider import GeminiProvider, GeminiRateLimitError  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _make_png_bytes(color=(30, 80, 120)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (120, 120), color=color).save(buf, format="PNG")
    return buf.getvalue()


def test_end_to_end_vertical_slice(client: TestClient, monkeypatch):
    # 1. Register user
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "name": "Test PM",
            "email": "testpm@example.com",
            "password": "StrongPassword123",
            "organisation_name": "Test Org",
            "role": "project_manager",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 2. Create project + zone
    proj = client.post(
        "/api/v1/projects",
        headers=headers,
        json={"name": "Test Tower", "code": "TT-01", "site_name": "North Site"},
    )
    assert proj.status_code == 201
    project_id = proj.json()["id"]

    zone = client.post(
        f"/api/v1/projects/{project_id}/zones",
        headers=headers,
        json={"code": "Z1", "name": "Tower 1 / Floor 1"},
    )
    assert zone.status_code == 201
    zone_id = zone.json()["id"]

    # 3. Import baseline schedule CSV
    csv_data = (
        "task_code,task_name,zone_code,planned_start,planned_finish,predecessor_codes,weight,status\n"
        "T1,Foundation,Z1,2026-01-01,2026-01-10,,1.0,delayed\n"
        "T2,Columns,Z1,2026-01-11,2026-01-20,T1,1.0,not_started\n"
    ).encode("utf-8")
    sched = client.post(
        f"/api/v1/projects/{project_id}/schedule/import",
        headers=headers,
        files={"file": ("schedule.csv", csv_data, "text/csv")},
    )
    assert sched.status_code == 200
    assert sched.json()["imported_count"] == 2

    # 4. Upload image evidence & verify duplicate rejection
    png = _make_png_bytes()
    up = client.post(
        f"/api/v1/projects/{project_id}/evidence/upload",
        headers=headers,
        data={"zone_id": zone_id},
        files={"file": ("site_photo.png", png, "image/png")},
    )
    assert up.status_code == 201
    ev_id = up.json()["id"]

    dup = client.post(
        f"/api/v1/projects/{project_id}/evidence/upload",
        headers=headers,
        data={"zone_id": zone_id},
        files={"file": ("site_photo_copy.png", png, "image/png")},
    )
    assert dup.status_code == 409

    # 5. Run LangGraph workflow with mocked GeminiProvider (avoiding live network in unit/integration test)
    def fake_analyze_images(self, **kwargs):
        return {
            "cached": False,
            "model_id": "gemini-2.5-flash",
            "tokens": 120,
            "data": {
                "overall_summary": "Reinforced concrete column formwork visible.",
                "insufficient_visual_evidence": False,
                "observations": [
                    {
                        "observation_type": "potential_safety_concern",
                        "description": "Missing guardrail on elevated slab edge.",
                        "zone_candidate": "Tower 1 / Floor 1",
                        "confidence": 0.82,
                        "limitations": ["Partial view of slab edge"],
                    }
                ],
            },
        }

    monkeypatch.setattr(GeminiProvider, "analyze_images_json", fake_analyze_images)
    monkeypatch.setattr(
        "app.ai.graphs.sitesense_graph.retrieve_knowledge",
        lambda *args, **kwargs: [],
    )

    from app.db.models import AgentRun
    db = SessionLocal()
    try:
        run = AgentRun(
            project_id=project_id,
            workflow_type="evidence_analysis",
            status="queued",
            checkpoint_json={"evidence_ids": [ev_id]},
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        finished = run_sitesense_workflow(db, run.id)
        assert finished.status == "waiting_for_review"
    finally:
        db.close()

    # 6. Review finding -> confirm
    fnds = client.get(f"/api/v1/projects/{project_id}/findings", headers=headers)
    assert fnds.status_code == 200
    findings_list = fnds.json()
    assert len(findings_list) >= 1
    finding_id = findings_list[0]["id"]

    rev = client.post(
        f"/api/v1/findings/{finding_id}/review",
        headers=headers,
        json={"decision": "confirmed", "comment": "Verified on site"},
    )
    assert rev.status_code == 200
    assert rev.json()["decision"] == "confirmed"

    # 7. Generate and download PDF report
    rep = client.post(
        f"/api/v1/projects/{project_id}/reports",
        headers=headers,
        json={"title": "Test Weekly Report", "period_start": "2026-01-01", "period_end": "2026-01-31"},
    )
    assert rep.status_code == 201
    report_id = rep.json()["id"]

    dl = client.get(f"/api/v1/reports/{report_id}/download", headers=headers)
    assert dl.status_code == 200
    assert dl.content[:5] == b"%PDF-"


def test_gemini_rate_limit_preserves_evidence_and_marks_rate_limited(client: TestClient, monkeypatch):
    login = client.post(
        "/api/v1/auth/login",
        json={"email": "testpm@example.com", "password": "StrongPassword123"},
    )
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    projs = client.get("/api/v1/projects", headers=headers).json()
    project_id = projs[0]["id"]

    png2 = _make_png_bytes(color=(90, 40, 20))
    up = client.post(
        f"/api/v1/projects/{project_id}/evidence/upload",
        headers=headers,
        files={"file": ("rate_limit_test.png", png2, "image/png")},
    )
    assert up.status_code == 201
    ev_id = up.json()["id"]

    def raise_429(self, **kwargs):
        raise GeminiRateLimitError("429 Too Many Requests", retry_after=30.0)

    monkeypatch.setattr(GeminiProvider, "analyze_images_json", raise_429)
    monkeypatch.setattr("app.ai.graphs.sitesense_graph.retrieve_knowledge", lambda *a, **kw: [])

    from app.db.models import AgentRun
    db = SessionLocal()
    try:
        run = AgentRun(
            project_id=project_id,
            workflow_type="evidence_analysis",
            status="queued",
            checkpoint_json={"evidence_ids": [ev_id]},
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        finished = run_sitesense_workflow(db, run.id)
        assert finished.status == "rate_limited"
        assert "429" in (finished.error_summary or "")
    finally:
        db.close()

    # Evidence must still exist
    ev_check = client.get(f"/api/v1/evidence/{ev_id}", headers=headers)
    assert ev_check.status_code == 200
