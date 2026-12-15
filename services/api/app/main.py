from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1 import auth, evidence, projects, reports, workflows
from app.core.config import get_settings
from app.core.logging import get_logger, setup_logging
from app.db.session import Base, SessionLocal, engine
from app.db.seed import seed_demo_data

settings = get_settings()
setup_logging()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.sqlalchemy_database_url.startswith("postgresql"):
        try:
            with engine.connect() as conn:
                conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
                conn.commit()
        except Exception as exc:
            logger.warning(f"Could not enable pgvector extension automatically: {exc}")

    # Ensure tables exist and seed demo project if empty
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_data(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="SiteSense API",
    description="Multimodal Construction Intelligence Platform",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_origin_regex=settings.CORS_ORIGIN_REGEX or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(projects.router, prefix=prefix)
app.include_router(evidence.router, prefix=prefix)
app.include_router(workflows.router, prefix=prefix)
app.include_router(reports.router, prefix=prefix)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "ai_provider": "gemini",
        "gemini_configured": bool(settings.GEMINI_API_KEY),
        "embedding_backend": settings.EMBEDDING_BACKEND,
        "storage_backend": settings.STORAGE_BACKEND,
        "queue_backend": settings.QUEUE_BACKEND,
    }
