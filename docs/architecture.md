# SiteSense Architecture

SiteSense is a multi-tenant-ready construction intelligence workspace combining:
- **Next.js + TypeScript + Tailwind CSS** (`apps/web`)
- **FastAPI + SQLAlchemy + Alembic** (`services/api`)
- **LangGraph** multi-agent orchestration (`app/ai/graphs/sitesense_graph.py`)
- **Google Gemini API** (`google-genai`) for text, vision, and audio transcription (`gemini-2.5-flash`, fallback `gemini-2.5-flash-lite`)
- **Gemini Embeddings** (`gemini-embedding-001`, Matryoshka `output_dimensionality=384` with deterministic 384-dim local fallback) + **PostgreSQL pgvector** (with SQLite cosine fallback for non-Docker local dev)
- **Redis + RQ** background worker (with inline thread fallback when `QUEUE_BACKEND=inline`)
- **MinIO / S3** object storage (with local filesystem fallback outside web root when `STORAGE_BACKEND=local`)
- **ReportLab** server-side PDF report generation

## Boundaries & Safeguards
- AI outputs are validated with Pydantic schemas and stored as `pending_review` until a human confirms or rejects them.
- Dates, schedule variance, dependency cycle checks, BOQ stock, and 0–100 risk scores are computed in deterministic Python (`app/services/construction_logic.py`).
- Gemini calls are guarded by a concurrency semaphore, daily request budget, per-workflow call limit, SHA-256 response cache, and `Retry-After` / exponential backoff.
