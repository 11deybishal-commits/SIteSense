import threading
from app.ai.graphs.sitesense_graph import run_sitesense_workflow
from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.session import SessionLocal

logger = get_logger(__name__)


def execute_analysis_run_job(run_id: str) -> None:
    db = SessionLocal()
    try:
        run_sitesense_workflow(db, run_id)
    except Exception as exc:
        logger.exception(f"Analysis run {run_id} crashed: {exc}")
        from app.db.models import AgentRun
        run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
        if run:
            run.status = "failed"
            run.error_summary = str(exc)
            db.commit()
    finally:
        db.close()


def enqueue_analysis_run(run_id: str) -> None:
    settings = get_settings()
    if settings.QUEUE_BACKEND.lower() == "redis":
        try:
            import redis
            from rq import Queue

            conn = redis.from_url(settings.REDIS_URL)
            q = Queue("sitesense", connection=conn)
            q.enqueue(execute_analysis_run_job, run_id, job_timeout=300)
            return
        except Exception as exc:
            logger.warning(f"Redis enqueue failed ({exc}); falling back to inline background thread")

    thread = threading.Thread(target=execute_analysis_run_job, args=(run_id,), daemon=True)
    thread.start()
