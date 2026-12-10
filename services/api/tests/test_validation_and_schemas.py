import io
import pytest
from fastapi import HTTPException
from PIL import Image
from pydantic import ValidationError

from app.ai.rag.chunker import chunk_segments
from app.ingestion.validator import validate_upload
from app.schemas.ai_outputs import RiskFinding, VisualObservation


def test_validate_upload_png_and_spoofed_extension():
    buf = io.BytesIO()
    Image.new("RGB", (64, 64), color=(10, 20, 30)).save(buf, format="PNG")
    png_bytes = buf.getvalue()

    ev_type, mime, sha = validate_upload("site.png", png_bytes, max_bytes=5 * 1024 * 1024)
    assert ev_type == "image"
    assert mime == "image/png"
    assert len(sha) == 64

    # Spoofed PDF extension on PNG bytes must fail
    with pytest.raises(HTTPException) as exc:
        validate_upload("fake.pdf", png_bytes, max_bytes=5 * 1024 * 1024)
    assert exc.value.status_code == 400


def test_pydantic_ai_schemas_reject_invalid_values():
    vo = VisualObservation(
        observation_type="work_activity",
        description="Masonry blockwork visible on second floor.",
        confidence=0.85,
        evidence=[],
    )
    assert vo.observation_type == "work_activity"

    with pytest.raises(ValidationError):
        RiskFinding(
            title="Bad Risk",
            description="Invalid score test",
            severity="high",
            score=150,  # > 100 must fail
            recommended_follow_up="Check",
        )


def test_chunk_segments_preserves_provenance():
    long_text = " ".join(f"word{i}" for i in range(950))
    chunks = chunk_segments([{"page_number": 3, "text": long_text}], chunk_words=450, overlap_words=75)
    assert len(chunks) >= 2
    assert all(c["metadata"]["page_number"] == 3 for c in chunks)
    assert len({c["chunk_hash"] for c in chunks}) == len(chunks)
