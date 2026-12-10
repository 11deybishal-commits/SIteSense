# SiteSense Architecture

SiteSense is a multi-tenant-ready construction intelligence workspace combining:
- **Next.js + TypeScript + Tailwind CSS** (`apps/web`)
- **FastAPI + SQLAlchemy + Alembic** (`services/api`)
- **LangGraph** multi-agent orchestration (`app/ai/graphs/sitesense_graph.py`)
- **Groq API** for text (`openai/gpt-oss-20b`), vision (`qwen/qwen3.8-27b`), and speech-to-text (`whisper-large-v3-turbo`)
- **Local Hugging Face** `sentence-transformers/all-MiniLM-L6-v2` embeddings + **PostgreSQL pgvector** (with SQLite cosine fallback for non-Docker local dev)
- **Redis + RQ** background worker (with inline thread fallback when `QUEUE_BACKEND=inline`)
- **MinIO / S3** object storage (with local filesystem fallback outside web root when `STORAGE_BACKEND=local`)
- **ReportLab** server-side PDF report generation

## Boundaries & Safeguards
- AI outputs are validated with Pydantic schemas and stored as `pending_review` until a human confirms or rejects them.
- Dates, schedule variance, dependency cycle checks, BOQ stock, and 0–100 risk scores are computed in deterministic Python (`app/services/construction_logic.py`).
- Groq calls are guarded by a concurrency semaphore, daily request budget, per-workflow call limit, SHA-256 response cache, and `Retry-After` backoff.
