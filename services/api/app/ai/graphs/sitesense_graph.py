import hashlib
import json
import time
from datetime import datetime, timezone
from typing import Any, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.ai.prompts.templates import (
    PROGRESS_SYNTHESIS_SYSTEM_PROMPT,
    PROMPT_VERSION,
    SITE_NOTE_SYSTEM_PROMPT,
    VISION_SYSTEM_PROMPT,
)
from app.ai.providers.gemini_provider import (
    GeminiConfigurationError,
    GeminiProvider,
    GeminiRateLimitError,
    GeminiRequestError,
)
from app.ai.rag.retriever import retrieve_knowledge
from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.models import (
    AgentRun,
    AgentStep,
    Evidence,
    EvidenceExtraction,
    Finding,
    MaterialItem,
    MaterialTransaction,
    Milestone,
    MilestoneDependency,
    Observation,
    Project,
    Site,
    Zone,
)
from app.ingestion.documents import extract_document_segments
from app.ingestion.media import convert_audio_to_wav_16k, sample_video_frames
from app.schemas.ai_outputs import ProgressAssessment, RiskFinding, VisualAnalysisOutput
from app.schemas.evidence import SiteNoteDraft
from app.services.construction_logic import (
    calculate_material_stock,
    calculate_risk_score,
    calculate_schedule_variance,
)
from app.storage.storage_client import get_storage

logger = get_logger(__name__)


class SiteSenseState(TypedDict, total=False):
    run_id: str
    project_id: str
    user_id: str
    task_type: str
    evidence_ids: list[str]
    evidence_manifest: list[dict[str, Any]]
    project_context: dict[str, Any]
    execution_plan: dict[str, Any]
    transcripts: list[dict[str, Any]]
    document_extractions: list[dict[str, Any]]
    visual_observations: list[dict[str, Any]]
    retrieved_context: list[dict[str, Any]]
    scope_references: list[dict[str, Any]]
    progress_assessments: list[dict[str, Any]]
    material_alerts: list[dict[str, Any]]
    risk_assessments: list[dict[str, Any]]
    safety_observations: list[dict[str, Any]]
    verifier_results: list[dict[str, Any]]
    pending_findings: list[dict[str, Any]]
    errors: list[dict[str, Any]]
    token_usage: dict[str, int]
    status: str
    next_action: str
    repair_attempts: int
    model_calls_count: int


def _log_step(
    db: Session,
    run_id: str,
    node_name: str,
    status: str,
    input_summary: str,
    output_summary: str,
    duration_ms: int,
    model_id: str | None = None,
    error_json: dict[str, Any] | None = None,
) -> None:
    db.add(
        AgentStep(
            agent_run_id=run_id,
            node_name=node_name,
            status=status,
            input_summary=input_summary[:1000],
            output_summary=output_summary[:1000],
            model_id=model_id,
            duration_ms=duration_ms,
            error_json=error_json,
        )
    )
    db.commit()


def _save_checkpoint(db: Session, run_id: str, state: SiteSenseState) -> None:
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if run:
        run.checkpoint_json = {
            "status": state.get("status"),
            "execution_plan": state.get("execution_plan"),
            "model_calls_count": state.get("model_calls_count", 0),
            "pending_findings_count": len(state.get("pending_findings", [])),
        }
        run.usage_json = state.get("token_usage", {})
        db.commit()


def run_sitesense_workflow(db: Session, run_id: str) -> AgentRun:
    """Execute the LangGraph multi-agent workflow for a persisted AgentRun."""
    settings = get_settings()
    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if not run:
        raise ValueError(f"AgentRun {run_id} not found")

    if run.status == "cancelled":
        return run

    run.status = "running"
    run.started_at = datetime.now(timezone.utc)
    db.commit()

    gemini_provider = GeminiProvider()
    storage = get_storage()

    initial_state: SiteSenseState = {
        "run_id": run.id,
        "project_id": run.project_id,
        "user_id": run.initiated_by or "",
        "task_type": run.workflow_type,
        "evidence_ids": (run.checkpoint_json or {}).get("evidence_ids", []),
        "evidence_manifest": [],
        "project_context": {},
        "execution_plan": {},
        "transcripts": [],
        "document_extractions": [],
        "visual_observations": [],
        "retrieved_context": [],
        "scope_references": [],
        "progress_assessments": [],
        "material_alerts": [],
        "risk_assessments": [],
        "safety_observations": [],
        "verifier_results": [],
        "pending_findings": [],
        "errors": [],
        "token_usage": {"total_tokens": 0, "model_calls": 0},
        "status": "running",
        "repair_attempts": 0,
        "model_calls_count": 0,
    }

    def _check_call_budget(state: SiteSenseState) -> None:
        if state.get("model_calls_count", 0) >= settings.GEMINI_MAX_CALLS_PER_WORKFLOW:
            raise GeminiRateLimitError(
                f"Workflow model call limit ({settings.GEMINI_MAX_CALLS_PER_WORKFLOW}) reached."
            )

    def intake_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        project = db.query(Project).filter(Project.id == state["project_id"]).first()
        sites = db.query(Site).filter(Site.project_id == state["project_id"]).all()
        site_ids = [s.id for s in sites]
        zones = db.query(Zone).filter(Zone.site_id.in_(site_ids)).all() if site_ids else []
        zone_map = {z.id: f"{z.code} - {z.name}" for z in zones}

        ev_ids = state.get("evidence_ids") or []
        q = db.query(Evidence).filter(Evidence.project_id == state["project_id"], Evidence.is_deleted.is_(False))
        if ev_ids:
            q = q.filter(Evidence.id.in_(ev_ids))
        else:
            q = q.order_by(Evidence.created_at.desc()).limit(5)
        evidences = q.all()

        manifest = []
        for ev in evidences:
            manifest.append({
                "evidence_id": ev.id,
                "evidence_type": ev.evidence_type,
                "filename": ev.filename,
                "mime_type": ev.mime_type,
                "zone_id": ev.zone_id,
                "zone_name": zone_map.get(ev.zone_id, "Unassigned") if ev.zone_id else "Unassigned",
                "storage_key": ev.storage_key,
                "working_key": ev.working_key,
                "sha256": ev.sha256,
            })

        state["evidence_manifest"] = manifest
        state["evidence_ids"] = [m["evidence_id"] for m in manifest]
        state["project_context"] = {
            "project_name": project.name if project else "",
            "project_code": project.code if project else "",
            "zones": [{"id": z.id, "code": z.code, "name": z.name} for z in zones],
        }
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db,
            state["run_id"],
            "intake_node",
            "completed",
            f"Loaded {len(ev_ids) or 'latest'} evidence IDs",
            f"Manifest built with {len(manifest)} evidence item(s)",
            dur,
        )
        return state

    def supervisor_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        manifest = state.get("evidence_manifest", [])
        modalities = {m["evidence_type"] for m in manifest}
        selected = ["knowledge_node", "progress_node", "material_node", "risk_safety_node", "verifier_node"]
        if "image" in modalities or "video" in modalities:
            selected.insert(0, "vision_node")
        if "audio" in modalities:
            selected.insert(0, "stt_node")
        if "document" in modalities:
            selected.insert(0, "document_node")

        plan = {
            "task_type": state.get("task_type", "evidence_analysis"),
            "modalities": sorted(modalities),
            "selected_nodes": selected,
            "rationale": f"Selected nodes based on modalities: {', '.join(sorted(modalities)) or 'schedule/project context only'}",
        }
        state["execution_plan"] = plan
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db,
            state["run_id"],
            "supervisor_node",
            "completed",
            f"Task: {plan['task_type']}, modalities: {plan['modalities']}",
            f"Planned nodes: {', '.join(selected)}",
            dur,
        )
        _save_checkpoint(db, state["run_id"], state)
        return state

    def vision_node(state: SiteSenseState) -> SiteSenseState:
        if "vision_node" not in state.get("execution_plan", {}).get("selected_nodes", []):
            return state
        t0 = time.perf_counter()
        visual_items = [m for m in state.get("evidence_manifest", []) if m["evidence_type"] in ("image", "video")]
        if not visual_items:
            return state

        obs_results: list[dict[str, Any]] = []
        pending: list[dict[str, Any]] = list(state.get("pending_findings", []))
        safety_obs: list[dict[str, Any]] = list(state.get("safety_observations", []))
        model_used = settings.GEMINI_VISION_MODEL

        try:
            # Collect images (or sampled frames for video), max 3 per Gemini request
            image_entries: list[tuple[dict[str, Any], bytes, float | None]] = []
            for item in visual_items:
                if item["evidence_type"] == "image":
                    key = item.get("working_key") or item["storage_key"]
                    img_bytes = storage.get_bytes(key)
                    image_entries.append((item, img_bytes, None))
                elif item["evidence_type"] == "video":
                    vid_bytes = storage.get_bytes(item["storage_key"])
                    frames = sample_video_frames(
                        vid_bytes,
                        interval_seconds=settings.VIDEO_FRAME_INTERVAL_SECONDS,
                        max_frames=settings.MAX_VIDEO_FRAMES,
                    )
                    for fr in frames[:3]:
                        image_entries.append((item, fr["bytes"], fr["timestamp_seconds"]))

            batch_size = settings.GEMINI_MAX_IMAGES_PER_REQUEST
            for i in range(0, len(image_entries), batch_size):
                batch = image_entries[i : i + batch_size]
                _check_call_budget(state)
                combined_hash = hashlib.sha256(
                    "".join(f"{b[0]['sha256']}:{b[2]}" for b in batch).encode("utf-8")
                ).hexdigest()
                zones_str = ", ".join(z["name"] for z in state["project_context"].get("zones", []))
                user_prompt = (
                    f"Project: {state['project_context'].get('project_name')}. "
                    f"Known zones: {zones_str}. "
                    f"Files: {', '.join(b[0]['filename'] for b in batch)}. "
                    "Describe visible construction work, materials, equipment, and any potential safety or quality concerns."
                )
                resp = gemini_provider.analyze_images_json(
                    system_prompt=VISION_SYSTEM_PROMPT,
                    user_prompt=user_prompt,
                    images_bytes=[b[1] for b in batch],
                    content_hash=combined_hash,
                    prompt_version=PROMPT_VERSION,
                    db=db,
                    project_id=state["project_id"],
                )
                state["model_calls_count"] = state.get("model_calls_count", 0) + 1
                state["token_usage"]["model_calls"] = state["model_calls_count"]
                state["token_usage"]["total_tokens"] = state["token_usage"].get("total_tokens", 0) + resp.get("tokens", 0)

                parsed = VisualAnalysisOutput.model_validate(resp["data"])
                primary_ev = batch[0][0]
                db.add(
                    EvidenceExtraction(
                        evidence_id=primary_ev["evidence_id"],
                        extraction_type="vision",
                        model_id=resp["model_id"],
                        prompt_version=PROMPT_VERSION,
                        raw_output_json=resp["data"],
                        parsed_output_json=parsed.model_dump(),
                        status="completed",
                    )
                )
                db.commit()

                for o in parsed.observations:
                    ev_ref = {
                        "evidence_id": primary_ev["evidence_id"],
                        "source_filename": primary_ev["filename"],
                        "source_type": primary_ev["evidence_type"],
                        "timestamp_seconds": batch[0][2],
                        "extraction_method": "vision",
                        "model_id": resp["model_id"],
                        "prompt_version": PROMPT_VERSION,
                    }
                    obs_dict = o.model_dump()
                    obs_dict["evidence"] = [ev_ref]
                    obs_dict["zone_id"] = primary_ev.get("zone_id")
                    obs_results.append(obs_dict)

                    if o.observation_type in ("potential_safety_concern", "potential_quality_concern"):
                        ftype = "safety" if o.observation_type == "potential_safety_concern" else "quality"
                        pending.append({
                            "finding_type": ftype,
                            "severity": "high" if ftype == "safety" else "medium",
                            "title": f"Potential {ftype} concern in {primary_ev.get('zone_name', 'site')}",
                            "description": o.description,
                            "confidence": o.confidence,
                            "zone_id": primary_ev.get("zone_id"),
                            "source_refs": [ev_ref],
                            "factors": o.limitations or ["Observed in site photograph"],
                            "proposed_action": f"Site engineer / safety officer to inspect {primary_ev.get('zone_name', 'area')} and verify.",
                        })
                        safety_obs.append(obs_dict)

            state["visual_observations"] = obs_results
            state["pending_findings"] = pending
            state["safety_observations"] = safety_obs
            dur = int((time.perf_counter() - t0) * 1000)
            _log_step(
                db, state["run_id"], "vision_node", "completed",
                f"Analyzed {len(image_entries)} image(s)",
                f"Extracted {len(obs_results)} visual observation(s)",
                dur, model_id=model_used,
            )
        except (GeminiRateLimitError, GeminiConfigurationError, GeminiRequestError, ValidationError) as exc:
            dur = int((time.perf_counter() - t0) * 1000)
            err_type = "rate_limited" if isinstance(exc, GeminiRateLimitError) else "failed"
            state["status"] = err_type
            state["errors"].append({"node": "vision_node", "type": type(exc).__name__, "message": str(exc)})
            _log_step(
                db, state["run_id"], "vision_node", err_type,
                f"Visual items: {len(visual_items)}", str(exc), dur,
                model_id=model_used, error_json={"error": str(exc)},
            )
        return state

    def stt_node(state: SiteSenseState) -> SiteSenseState:
        if "stt_node" not in state.get("execution_plan", {}).get("selected_nodes", []):
            return state
        if state.get("status") in ("rate_limited", "failed"):
            return state
        t0 = time.perf_counter()
        audio_items = [m for m in state.get("evidence_manifest", []) if m["evidence_type"] == "audio"]
        if not audio_items:
            return state

        transcripts: list[dict[str, Any]] = []
        pending: list[dict[str, Any]] = list(state.get("pending_findings", []))
        try:
            for item in audio_items:
                _check_call_budget(state)
                raw_bytes = storage.get_bytes(item["storage_key"])
                ext = "." + item["filename"].rsplit(".", 1)[-1].lower() if "." in item["filename"] else ".wav"
                wav_bytes = convert_audio_to_wav_16k(raw_bytes, ext)
                stt_resp = gemini_provider.transcribe_audio(
                    audio_bytes=wav_bytes,
                    filename=item["filename"] if wav_bytes is raw_bytes else "audio.wav",
                    content_hash=item["sha256"],
                    prompt_version=PROMPT_VERSION,
                    db=db,
                    project_id=state["project_id"],
                )
                state["model_calls_count"] = state.get("model_calls_count", 0) + 1
                state["token_usage"]["model_calls"] = state["model_calls_count"]
                state["token_usage"]["total_tokens"] = state["token_usage"].get("total_tokens", 0) + stt_resp.get("tokens", 0)
                transcript_text = stt_resp["data"].get("text", "")

                _check_call_budget(state)
                note_resp = gemini_provider.generate_text_json(
                    system_prompt=SITE_NOTE_SYSTEM_PROMPT,
                    user_prompt=f"Transcript: {transcript_text}",
                    content_hash=hashlib.sha256(transcript_text.encode("utf-8")).hexdigest(),
                    prompt_version=PROMPT_VERSION,
                    db=db,
                    project_id=state["project_id"],
                )
                state["model_calls_count"] = state.get("model_calls_count", 0) + 1
                state["token_usage"]["model_calls"] = state["model_calls_count"]
                state["token_usage"]["total_tokens"] = state["token_usage"].get("total_tokens", 0) + note_resp.get("tokens", 0)
                draft = SiteNoteDraft.model_validate(note_resp["data"])

                db.add(
                    EvidenceExtraction(
                        evidence_id=item["evidence_id"],
                        extraction_type="speech_to_text",
                        model_id=stt_resp["model_id"],
                        prompt_version=PROMPT_VERSION,
                        raw_output_json=stt_resp["data"],
                        parsed_output_json=draft.model_dump(),
                        status="completed",
                    )
                )
                db.commit()

                ev_ref = {
                    "evidence_id": item["evidence_id"],
                    "source_filename": item["filename"],
                    "source_type": "audio",
                    "extraction_method": "speech_to_text",
                    "model_id": stt_resp["model_id"],
                    "prompt_version": PROMPT_VERSION,
                    "excerpt": transcript_text[:250],
                }
                transcripts.append({
                    "evidence_id": item["evidence_id"],
                    "text": transcript_text,
                    "draft": draft.model_dump(),
                    "evidence": ev_ref,
                })
                for issue in draft.potential_issues:
                    pending.append({
                        "finding_type": "material" if "cement" in issue.lower() or "material" in issue.lower() or "delay" in issue.lower() else "progress",
                        "severity": "medium",
                        "title": f"Voice update issue: {issue[:80]}",
                        "description": f"{draft.summary} (Reported issue: {issue})",
                        "confidence": draft.confidence,
                        "zone_id": item.get("zone_id"),
                        "source_refs": [ev_ref],
                        "factors": ["Extracted from site engineer voice note transcript"],
                        "proposed_action": "Confirm zone/material details with site engineer.",
                    })

            state["transcripts"] = transcripts
            state["pending_findings"] = pending
            dur = int((time.perf_counter() - t0) * 1000)
            _log_step(
                db, state["run_id"], "stt_node", "completed",
                f"Transcribed {len(audio_items)} audio file(s)",
                f"Generated {len(transcripts)} site note draft(s)",
                dur, model_id=settings.GEMINI_STT_MODEL,
            )
        except (GeminiRateLimitError, GeminiConfigurationError, GeminiRequestError, ValidationError) as exc:
            dur = int((time.perf_counter() - t0) * 1000)
            err_type = "rate_limited" if isinstance(exc, GeminiRateLimitError) else "failed"
            state["status"] = err_type
            state["errors"].append({"node": "stt_node", "type": type(exc).__name__, "message": str(exc)})
            _log_step(
                db, state["run_id"], "stt_node", err_type,
                f"Audio items: {len(audio_items)}", str(exc), dur,
                model_id=settings.GEMINI_STT_MODEL, error_json={"error": str(exc)},
            )
        return state

    def document_node(state: SiteSenseState) -> SiteSenseState:
        if "document_node" not in state.get("execution_plan", {}).get("selected_nodes", []):
            return state
        t0 = time.perf_counter()
        doc_items = [m for m in state.get("evidence_manifest", []) if m["evidence_type"] == "document"]
        extractions: list[dict[str, Any]] = []
        for item in doc_items:
            raw_bytes = storage.get_bytes(item["storage_key"])
            segs = extract_document_segments(item["filename"], item["mime_type"], raw_bytes)
            extractions.append({
                "evidence_id": item["evidence_id"],
                "filename": item["filename"],
                "segments_count": len(segs),
                "preview": segs[0]["text"][:200] if segs else "",
            })
        state["document_extractions"] = extractions
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "document_node", "completed",
            f"Parsed {len(doc_items)} document(s)",
            f"Extracted segments from {len(extractions)} document(s)",
            dur,
        )
        return state

    def knowledge_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        query_parts = [state["project_context"].get("project_name", "")]
        for vo in state.get("visual_observations", [])[:3]:
            query_parts.append(vo.get("description", ""))
        for tr in state.get("transcripts", [])[:2]:
            query_parts.append(tr.get("text", "")[:200])
        query = " ".join(p for p in query_parts if p).strip() or "construction progress specification"
        passages = retrieve_knowledge(db, state["project_id"], query, top_k=5)
        state["retrieved_context"] = passages
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "knowledge_node", "completed",
            f"Query: {query[:120]}",
            f"Retrieved {len(passages)} knowledge passage(s)",
            dur, model_id=settings.GEMINI_EMBEDDING_MODEL if settings.EMBEDDING_BACKEND.lower() == "gemini" else "local-hash-384",
        )
        return state

    def progress_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        milestones = db.query(Milestone).filter(Milestone.project_id == state["project_id"]).all()
        assessments: list[dict[str, Any]] = []
        for ms in milestones:
            var_days, is_est = calculate_schedule_variance(ms.planned_finish, ms.actual_finish)
            if ms.status == "completed_confirmed":
                continue
            if var_days is not None and var_days > 0:
                assessments.append({
                    "milestone_id": ms.id,
                    "task_code": ms.task_code,
                    "name": ms.name,
                    "status_candidate": "delayed" if var_days > 3 else "at_risk",
                    "variance_days": var_days,
                    "variance_is_estimate": is_est,
                })

        # Optional concise LLM synthesis only if we have visual/transcript evidence and budget
        if (state.get("visual_observations") or state.get("transcripts")) and assessments and state.get("status") == "running":
            try:
                _check_call_budget(state)
                summary_payload = {
                    "milestones": assessments[:5],
                    "visual_observations": [v.get("description") for v in state.get("visual_observations", [])[:4]],
                    "transcripts": [t.get("text", "")[:300] for t in state.get("transcripts", [])[:2]],
                }
                c_hash = hashlib.sha256(json.dumps(summary_payload, sort_keys=True).encode("utf-8")).hexdigest()
                resp = gemini_provider.generate_text_json(
                    system_prompt=PROGRESS_SYNTHESIS_SYSTEM_PROMPT,
                    user_prompt=json.dumps(summary_payload),
                    content_hash=c_hash,
                    prompt_version=PROMPT_VERSION,
                    db=db,
                    project_id=state["project_id"],
                )
                state["model_calls_count"] = state.get("model_calls_count", 0) + 1
                state["token_usage"]["model_calls"] = state["model_calls_count"]
                state["token_usage"]["total_tokens"] = state["token_usage"].get("total_tokens", 0) + resp.get("tokens", 0)
                for item in resp["data"].get("assessments", []):
                    ProgressAssessment.model_validate(item)
            except Exception as exc:
                logger.warning(f"Progress LLM synthesis skipped/failed cleanly: {exc}")

        state["progress_assessments"] = assessments
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "progress_node", "completed",
            f"Evaluated {len(milestones)} milestones",
            f"Identified {len(assessments)} at-risk/delayed milestone(s)",
            dur,
        )
        return state

    def material_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        items = db.query(MaterialItem).filter(MaterialItem.project_id == state["project_id"]).all()
        alerts: list[dict[str, Any]] = []
        for item in items:
            txs = db.query(MaterialTransaction).filter(MaterialTransaction.material_item_id == item.id).all()
            opening = sum(t.quantity for t in txs if t.transaction_type == "opening")
            received = sum(t.quantity for t in txs if t.transaction_type == "received")
            issued = sum(t.quantity for t in txs if t.transaction_type == "issued")
            calc = calculate_material_stock(item.planned_quantity, opening, received, issued)
            if calc["status"] in ("shortage", "data_gap"):
                alerts.append({
                    "item_id": item.id,
                    "item_code": item.item_code,
                    "item_name": item.name,
                    "unit": item.unit,
                    "shortage_quantity": calc["shortage_quantity"],
                    "available_stock": calc["available_stock"],
                    "planned_quantity": item.planned_quantity,
                    "status": calc["status"],
                })
        state["material_alerts"] = alerts
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "material_node", "completed",
            f"Checked {len(items)} BOQ material items",
            f"Found {len(alerts)} material alert(s)",
            dur,
        )
        return state

    def risk_safety_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        pending = list(state.get("pending_findings", []))
        ev_refs = [
            {
                "evidence_id": m["evidence_id"],
                "source_filename": m["filename"],
                "source_type": m["evidence_type"],
                "extraction_method": "deterministic_rule",
            }
            for m in state.get("evidence_manifest", [])[:2]
        ]

        # Deterministic risk scoring for delayed milestones
        milestones = db.query(Milestone).filter(Milestone.project_id == state["project_id"]).all()
        ms_map = {m.id: m for m in milestones}
        deps = db.query(MilestoneDependency).all()
        pred_by_ms: dict[str, list[str]] = {}
        for d in deps:
            pred_by_ms.setdefault(d.milestone_id, []).append(d.predecessor_milestone_id)

        max_shortage_ratio = 0.0
        for ma in state.get("material_alerts", []):
            if ma.get("shortage_quantity") and ma.get("planned_quantity"):
                ratio = ma["shortage_quantity"] / ma["planned_quantity"]
                max_shortage_ratio = max(max_shortage_ratio, ratio)

        risks: list[dict[str, Any]] = []
        for ms in milestones:
            if ms.status == "completed_confirmed":
                continue
            var_days, _ = calculate_schedule_variance(ms.planned_finish, ms.actual_finish)
            days_late = max(0, var_days or 0)
            blocked = sum(
                1
                for pid in pred_by_ms.get(ms.id, [])
                if pid in ms_map and ms_map[pid].status != "completed_confirmed"
            )
            score, severity, factors = calculate_risk_score(
                days_late=days_late,
                blocked_predecessors_count=blocked,
                material_shortage_ratio=max_shortage_ratio,
                unresolved_observations_count=len(state.get("safety_observations", [])),
                safety_quality_urgency_level=2 if state.get("safety_observations") else 0,
            )
            if score >= 30:
                risk_item = {
                    "finding_type": "risk",
                    "severity": severity,
                    "score": score,
                    "title": f"Schedule & delivery risk on {ms.task_code}: {ms.name}",
                    "description": f"Milestone {ms.task_code} ({ms.name}) scored {score}/100 ({severity}).",
                    "zone_id": ms.zone_id,
                    "factors": factors,
                    "source_refs": ev_refs,
                    "proposed_action": "Review predecessor dependencies and material stock allocation.",
                }
                risks.append(risk_item)
                pending.append(risk_item)

        state["risk_assessments"] = risks
        state["pending_findings"] = pending
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "risk_safety_node", "completed",
            f"Evaluated {len(milestones)} milestones",
            f"Generated {len(risks)} deterministic risk finding(s)",
            dur,
        )
        return state

    def verifier_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        valid_ev_ids = {
            row[0]
            for row in db.query(Evidence.id).filter(Evidence.project_id == state["project_id"]).all()
        }
        verified: list[dict[str, Any]] = []
        errors: list[str] = []

        for f in state.get("pending_findings", []):
            refs = f.get("source_refs", [])
            bad_refs = [r.get("evidence_id") for r in refs if r.get("evidence_id") not in valid_ev_ids]
            if bad_refs:
                errors.append(f"Finding '{f.get('title')}' references invalid evidence IDs: {bad_refs}")
                continue
            if f.get("finding_type") == "risk":
                try:
                    RiskFinding.model_validate({
                        "title": f["title"],
                        "description": f["description"],
                        "severity": f["severity"],
                        "score": f.get("score", 50),
                        "contributing_factors": f.get("factors", []),
                        "recommended_follow_up": f.get("proposed_action") or "Review required",
                        "evidence": refs,
                    })
                except ValidationError as ve:
                    errors.append(f"Schema validation error: {ve}")
                    continue
            verified.append(f)

        state["pending_findings"] = verified
        state["verifier_results"] = [{"valid": len(errors) == 0, "errors": errors, "verified_count": len(verified)}]
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "verifier_node", "completed" if not errors else "needs_repair",
            f"Checked {len(verified) + len(errors)} finding(s)",
            f"Verified {len(verified)} finding(s); {len(errors)} error(s)",
            dur,
            error_json={"errors": errors} if errors else None,
        )
        return state

    def repair_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        state["repair_attempts"] = state.get("repair_attempts", 0) + 1
        valid_ev_ids = {
            row[0]
            for row in db.query(Evidence.id).filter(Evidence.project_id == state["project_id"]).all()
        }
        repaired: list[dict[str, Any]] = []
        fallback_ev_id = next(iter(valid_ev_ids), None)
        for f in state.get("pending_findings", []):
            refs = [r for r in f.get("source_refs", []) if r.get("evidence_id") in valid_ev_ids]
            if not refs and fallback_ev_id:
                refs = [{"evidence_id": fallback_ev_id, "extraction_method": "repair_fallback"}]
            f["source_refs"] = refs
            if f.get("score") is not None:
                f["score"] = max(0, min(100, int(f["score"])))
            repaired.append(f)
        state["pending_findings"] = repaired
        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db,
            state["run_id"],
            "repair_node",
            "completed",
            f"Repair attempt {state['repair_attempts']}",
            f"Normalized {len(repaired)} finding(s) for re-verification",
            dur,
        )
        return state

    def _route_after_verifier(state: SiteSenseState) -> str:
        results = state.get("verifier_results") or []
        latest = results[-1] if results else {"valid": True}
        if not latest.get("valid", True) and state.get("repair_attempts", 0) < 1:
            return "repair_node"
        return "persist_node"

    def persist_node(state: SiteSenseState) -> SiteSenseState:
        t0 = time.perf_counter()
        # Persist observations
        for vo in state.get("visual_observations", []):
            ev_id = vo["evidence"][0]["evidence_id"] if vo.get("evidence") else None
            db.add(
                Observation(
                    project_id=state["project_id"],
                    zone_id=vo.get("zone_id"),
                    evidence_id=ev_id,
                    observation_type=vo["observation_type"],
                    description=vo["description"],
                    confidence=vo.get("confidence"),
                    review_status="pending_review",
                    created_by_agent="vision_node",
                )
            )

        # Persist findings (always pending_review)
        for f in state.get("pending_findings", []):
            db.add(
                Finding(
                    project_id=state["project_id"],
                    zone_id=f.get("zone_id"),
                    finding_type=f["finding_type"],
                    severity=f["severity"],
                    title=f["title"][:255],
                    description=f["description"],
                    confidence=f.get("confidence"),
                    score=f.get("score"),
                    status="pending_review",
                    source_refs_json=f.get("source_refs", []),
                    factors_json=f.get("factors", []),
                    proposed_action=f.get("proposed_action"),
                    agent_run_id=state["run_id"],
                )
            )
        db.commit()

        dur = int((time.perf_counter() - t0) * 1000)
        _log_step(
            db, state["run_id"], "persist_node", "completed",
            f"Persisting {len(state.get('pending_findings', []))} finding(s)",
            "Saved pending findings and observations for human review",
            dur,
        )
        return state

    # Build LangGraph
    builder = StateGraph(SiteSenseState)
    builder.add_node("intake_node", intake_node)
    builder.add_node("supervisor_node", supervisor_node)
    builder.add_node("vision_node", vision_node)
    builder.add_node("stt_node", stt_node)
    builder.add_node("document_node", document_node)
    builder.add_node("knowledge_node", knowledge_node)
    builder.add_node("progress_node", progress_node)
    builder.add_node("material_node", material_node)
    builder.add_node("risk_safety_node", risk_safety_node)
    builder.add_node("verifier_node", verifier_node)
    builder.add_node("repair_node", repair_node)
    builder.add_node("persist_node", persist_node)

    builder.add_edge(START, "intake_node")
    builder.add_edge("intake_node", "supervisor_node")
    builder.add_edge("supervisor_node", "vision_node")
    builder.add_edge("vision_node", "stt_node")
    builder.add_edge("stt_node", "document_node")
    builder.add_edge("document_node", "knowledge_node")
    builder.add_edge("knowledge_node", "progress_node")
    builder.add_edge("progress_node", "material_node")
    builder.add_edge("material_node", "risk_safety_node")
    builder.add_edge("risk_safety_node", "verifier_node")
    builder.add_conditional_edges(
        "verifier_node",
        _route_after_verifier,
        {"repair_node": "repair_node", "persist_node": "persist_node"},
    )
    builder.add_edge("repair_node", "verifier_node")
    builder.add_edge("persist_node", END)

    graph = builder.compile()
    final_state = graph.invoke(initial_state)

    run = db.query(AgentRun).filter(AgentRun.id == run_id).first()
    if run:
        if final_state.get("status") == "rate_limited":
            run.status = "rate_limited"
            run.error_summary = "; ".join(e["message"] for e in final_state.get("errors", []))
        elif final_state.get("status") == "failed":
            run.status = "failed"
            run.error_summary = "; ".join(e["message"] for e in final_state.get("errors", []))
        elif final_state.get("pending_findings"):
            run.status = "waiting_for_review"
        else:
            run.status = "completed"
        run.finished_at = datetime.now(timezone.utc)
        run.usage_json = final_state.get("token_usage", {})
        run.checkpoint_json = {
            "execution_plan": final_state.get("execution_plan", {}),
            "model_calls_count": final_state.get("model_calls_count", 0),
            "pending_findings_count": len(final_state.get("pending_findings", [])),
        }
        db.commit()
        db.refresh(run)
    return run
