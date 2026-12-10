from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    APP_NAME: str = "SiteSense"
    API_V1_PREFIX: str = "/api/v1"
    SECRET_KEY: str = "dev-only-change-me-in-production-sitesense-secret-key-2026"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Database: PostgreSQL + pgvector in prod/Render; SQLite for local dev
    DATABASE_URL: str = "sqlite:///./sitesense_dev.db"

    # Queue: 'redis' or 'inline' (inline works on Render without separate Redis/worker)
    QUEUE_BACKEND: str = "inline"
    REDIS_URL: str = "redis://localhost:6379/0"

    # Storage: 's3' (MinIO/R2) or 'local'
    STORAGE_BACKEND: str = "local"
    S3_ENDPOINT: str = "http://localhost:9000"
    S3_ACCESS_KEY: str = "sitesense"
    S3_SECRET_KEY: str = "sitesense-secret-key"
    S3_BUCKET: str = "sitesense-files"
    S3_SECURE: bool = False
    LOCAL_STORAGE_DIR: str = "./.local_storage"

    # Groq API (backend only, never exposed to frontend)
    GROQ_API_KEY: str = ""
    GROQ_TEXT_MODEL: str = "openai/gpt-oss-20b"
    GROQ_VISION_MODEL: str = "qwen/qwen3.8-27b"
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"
    GROQ_STT_FALLBACK_MODEL: str = "whisper-large-v3"
    GROQ_MAX_CONCURRENT_REQUESTS: int = 2
    GROQ_DAILY_REQUEST_BUDGET: int = 150
    GROQ_MAX_CALLS_PER_WORKFLOW: int = 8
    GROQ_MAX_IMAGES_PER_REQUEST: int = 3
    GROQ_TIMEOUT_SECONDS: int = 60

    # Local Hugging Face embeddings (no hosted HF Inference Providers)
    HF_EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    HF_LOCAL_CACHE_DIR: str = "./.model-cache"
    EMBEDDING_DEVICE: str = "cpu"
    EMBEDDING_DIM: int = 384

    # Upload & media limits
    MAX_UPLOAD_MB: int = 30
    MAX_VIDEO_SECONDS: int = 90
    VIDEO_FRAME_INTERVAL_SECONDS: int = 5
    MAX_VIDEO_FRAMES: int = 12

    # CORS (supports Netlify production & preview URLs)
    CORS_ORIGINS: str = "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
    CORS_ORIGIN_REGEX: str = r"https://.*\.netlify\.app"

    @property
    def sqlalchemy_database_url(self) -> str:
        url = self.DATABASE_URL
        if url.startswith("postgres://"):
            return url.replace("postgres://", "postgresql+psycopg://", 1)
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return url.replace("postgresql://", "postgresql+psycopg://", 1)
        return url

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.MAX_UPLOAD_MB * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
