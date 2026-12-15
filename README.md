# SiteSense — Multimodal Construction Intelligence Platform

> **Convert site photographs, field voice memos, engineering drawings, BOQs, and baseline schedules into evidence-backed progress insights, explainable risk scores, and audit-ready PDF reports—governed by human engineering review.**

**Live Application:** https://sitesense-apps.vercel.app/  
**API Health Endpoint:** https://sitesense-api-mv7p.onrender.com/health  
**Demo Workspace Credentials:** `pm@sitesense.demo` / `SiteSenseDemo!2026` *(or click **Explore Riverside Complex**)*

[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2014%20%2B%20TypeScript-08090C?style=flat-square)](https://nextjs.org/)
[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy-009688?style=flat-square)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-1C3C3C?style=flat-square)](https://langchain-ai.github.io/langgraph/)
[![Gemini](https://img.shields.io/badge/AI-Google%20Gemini%202.5%20Flash-2F53F4?style=flat-square)](https://ai.google.dev/)
[![Embeddings](https://img.shields.io/badge/Embeddings-gemini--embedding--001%20(384d)-1A73E8?style=flat-square)](https://ai.google.dev/gemini-api/docs/embeddings)

> **Advisory Disclaimer:** SiteSense is a project management and field-verification support tool. It is **not** a certified structural inspection, safety compliance certification, or autonomous payment/approval system. All AI-generated observations and findings require human engineering review before project sign-off.

---

## Table of Contents
1. [Problem Statement & Engineering Boundaries](#1-problem-statement--engineering-boundaries)
2. [System Architecture & Technology Stack](#2-system-architecture--technology-stack)
3. [LangGraph Multi-Agent Orchestration](#3-langgraph-multi-agent-orchestration)
4. [Deterministic Engineering & Risk Engine](#4-deterministic-engineering--risk-engine)
5. [Hybrid RAG & Revision Governance](#5-hybrid-rag--revision-governance)
6. [Security, Upload Hardening & Quota Guardrails](#6-security-upload-hardening--quota-guardrails)
7. [Database Schema](#7-database-schema)
8. [Testing, Evaluation & Verification Kit](#8-testing-evaluation--verification-kit)
9. [Repository Structure](#9-repository-structure)
10. [Quick Start & Cloud Deployment (Render + Vercel)](#10-quick-start--cloud-deployment-render--vercel)

---

## 1. Problem Statement & Engineering Boundaries

Construction teams generate fragmented evidence daily across site photographs, field voice notes, engineering drawings, BOQ spreadsheets, stock registers, and baseline schedules. Manually reconciling what was planned against what happened on site delays risk detection and weakens auditability.

**SiteSense** enforces three strict engineering boundaries:
1. **Evidence-First Provenance:** Every AI observation and risk finding links back to stored evidence IDs, SHA-256 file hashes, extraction metadata, and document page/sheet/row coordinates.
2. **Deterministic Math, Probabilistic Interpretation:** Multimodal LLMs interpret unstructured visual, audio, and textual evidence; **tested Python functions** compute dates, schedule variance, dependency cycles, BOQ stock shortages, and risk scores.
3. **Human-in-the-Loop Governance:** AI findings persist with status `pending_review` until an authorized reviewer confirms, edits, flags for follow-up, or rejects them. Only human reviewers can transition a milestone to `completed_confirmed`.

---

## 2. System Architecture & Technology Stack

```mermaid
flowchart TB
    U[Project Manager / Site Engineer] --> UI[Next.js 14 Web Workspace — Vercel]
    UI -->|JWT + REST /api/v1| API[FastAPI Backend — Render]
    API --> AUTH[RBAC & Org Isolation]
    API --> DB[(PostgreSQL + pgvector / SQLite Dev)]
    API --> OBJ[(Local / S3-Compatible Storage)]
    API --> Q[Inline / Redis RQ Worker]
    Q --> WORKER[Background Workflow Runner]
    WORKER --> GRAPH[LangGraph Supervisor]

    GRAPH --> INTAKE[Evidence Intake & Validation]
    INTAKE --> DOC[PDF / XLSX / CSV / DOCX Parser]
    INTAKE --> AUDIO[FFmpeg + Gemini Audio STT]
    INTAKE --> VISION[Pillow + FFmpeg + Gemini Vision]

    GRAPH --> KNOW[Hybrid RAG Retrieval]
    KNOW --> EMB[Gemini gemini-embedding-001 384d]
    EMB --> DB

    GRAPH --> PROG[Deterministic Progress & Schedule]
    GRAPH --> MAT[Deterministic BOQ & Stock]
    GRAPH --> RISK[Explainable 0-100 Risk Scoring]

    DOC --> VERIFY[Pydantic & Provenance Verifier]
    AUDIO --> VERIFY
    VISION --> VERIFY
    KNOW --> VERIFY
    PROG --> VERIFY
    MAT --> VERIFY
    RISK --> VERIFY

    VERIFY --> REVIEW[Human Review Queue]
    REVIEW --> DB
    REVIEW --> REPORT[ReportLab PDF Export]
    REPORT --> OBJ
```

| Layer | Technology | Responsibility |
|---|---|---|
| **Frontend** | Next.js 14 (App Router), TypeScript, Tailwind CSS | Architectural editorial landing, portfolio, and multi-tab project operations workspace |
| **Backend API** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 | JWT auth/RBAC, magic-byte file validation, project/schedule/BOQ APIs, review governance |
| **Orchestration** | LangGraph (`StateGraph`) | Modality-aware routing, bounded repair, persistent `AgentStep` execution traces |
| **Multimodal AI** | Google GenAI SDK (`google-genai`) — `gemini-2.5-flash` (fallback `gemini-2.5-flash-lite`) | Visual site inspection, native audio transcription, structured JSON extraction & synthesis |
| **Embeddings** | `gemini-embedding-001` (Matryoshka `output_dimensionality=384`, L2-normalized) + local hash fallback | Unified RAG document indexing & semantic query retrieval |
| **Database & Vector** | PostgreSQL + `pgvector` (SQLite fallback for local dev) | 22 normalized relational tables, audit logs, response cache, vector search |
| **Media & Parsing** | PyMuPDF, openpyxl, python-docx, pandas, Pillow, imagehash, FFmpeg | Magic-byte validation, perceptual hashing, video frame sampling, document parsing |
| **Deliverables** | ReportLab | Server-side evidence-linked weekly progress & risk PDF reports |

---

## 3. LangGraph Multi-Agent Orchestration

Rather than invoking every model on every upload, the **Supervisor** inspects the evidence manifest and activates only the required nodes:

```mermaid
flowchart TD
    START([Start]) --> INTAKE[intake_node: Load evidence manifest & zones]
    INTAKE --> SUP[supervisor_node: Build modality execution plan]
    SUP --> VIS[vision_node: Gemini Vision if image/video]
    VIS --> STT[stt_node: FFmpeg + Gemini Audio + JSON Note if audio]
    STT --> DOC[document_node: PyMuPDF/XLSX/CSV/DOCX if document]
    DOC --> KNOW[knowledge_node: Gemini Embeddings + Hybrid Search]
    KNOW --> PROG[progress_node: Deterministic schedule variance]
    PROG --> MAT[material_node: Deterministic BOQ stock check]
    MAT --> RISK[risk_safety_node: Explainable 0-100 risk scoring]
    RISK --> VERIFY[verifier_node: Pydantic + evidence_id DB check]
    VERIFY -->|Invalid & attempts < 1| REPAIR[repair_node: Bounded 1-pass normalization]
    REPAIR --> VERIFY
    VERIFY -->|Valid or repaired| PERSIST[persist_node: Save as pending_review]
    PERSIST --> END([End])
```

- Every node writes an `AgentStep` trace record (`node_name`, `status`, `model_id`, `duration_ms`, `input_summary`, `output_summary`, `error_json`).
- **Graceful Degradation:** On HTTP `429` or daily request budget exhaustion, uploaded evidence remains safely persisted and the run transitions to `rate_limited` with the exact redacted error surfaced in the UI.

---

## 4. Deterministic Engineering & Risk Engine

All quantitative calculations live in [construction_logic.py](services/api/app/services/construction_logic.py):

1. **Schedule Variance:**
   $$\text{finish\_variance\_days} = \text{actual\_or\_today\_date} - \text{planned\_finish\_date}$$
   When `actual_finish` is absent, variance is explicitly flagged as an estimate (`variance_is_estimate = True`).
2. **Schedule Cycle & Dependency Validation:**
   CSV baseline imports validate unique `task_code`s, merge existing project milestones and dependencies to validate cross-import predecessors, reject self-loops, and run DFS cycle detection before persistence.
3. **Explainable Risk Score (`0–100`):**
   - Schedule lateness (`0–30 pts`)
   - Blocked predecessor count (`0–20 pts`)
   - Material shortage ratio (`0–20 pts`)
   - Unresolved site observations (`0–15 pts`)
   - Safety/quality urgency (`0–15 pts`)
   Mapped to `low` (`0–29`), `medium` (`30–59`), `high` (`60–79`), and `critical` (`80–100`) with human-readable factor breakdowns.
4. **BOQ Material Stock:**
   $$\text{available\_stock} = \text{opening} + \text{received} - \text{issued}, \quad \text{shortage} = \max(0, \text{planned} - \text{available\_stock})$$
   Missing quantities explicitly return `data_gap` instead of guessing.

---

## 5. Hybrid RAG & Revision Governance

1. Documents are parsed with provenance (`page_number`, `sheet_name`, `row_number`) and split into ~450-word chunks with 75-word overlap ([chunker.py](services/api/app/ai/rag/chunker.py)).
2. Embeddings are generated via **Gemini `gemini-embedding-001`** (`output_dimensionality=384`, L2-normalized) with an automatic deterministic 384-dim fallback when offline or unkeyed ([embedding_provider.py](services/api/app/ai/providers/embedding_provider.py)), and deduplicated by `sha256` chunk hash.
3. Approving a new revision (`POST /api/v1/documents/{id}/confirm`) automatically marks prior revisions of the same document `superseded` (`is_active = False`) so outdated specifications never pollute active retrieval.
4. Hybrid retrieval combines metadata filtering, cosine similarity, and lexical keyword boost ([retriever.py](services/api/app/ai/rag/retriever.py)).

---

## 6. Security, Upload Hardening & Quota Guardrails

- **Upload Hardening:** Enforces file size limits, extension allowlist, magic-byte signature verification, and SHA-256 duplicate rejection ([validator.py](services/api/app/ingestion/validator.py)).
- **Private Storage & Log Redaction:** Original files, working copies, thumbnails, and PDF reports are served only through authenticated endpoints. Structured logs redact `AIza…`, `AQ.…`, and `Bearer` credentials ([logging.py](services/api/app/core/logging.py)).
- **Gemini Quota & Retry Guardrails ([gemini_provider.py](services/api/app/ai/providers/gemini_provider.py)):**
  - Concurrency semaphore (`GEMINI_MAX_CONCURRENT_REQUESTS=2`)
  - Daily request budget (`GEMINI_DAILY_REQUEST_BUDGET=150`) persisted in `daily_usage_counters`
  - Per-workflow model call cap (`GEMINI_MAX_CALLS_PER_WORKFLOW=8`)
  - Persistent SHA-256 response cache (`sha256(content_hash + prompt_version + model_id)`)
  - Exponential backoff with jitter on `429` / `5xx` / timeouts; never retries `400`/`401`/`403`/`404` errors.

---

## 7. Database Schema

22 normalized relational tables + vector store in [models.py](services/api/app/db/models.py):
- **Identity & Access:** `organisations`, `users`, `memberships`, `audit_logs`
- **Project Hierarchy:** `projects`, `sites`, `zones`, `work_packages`, `milestones`, `milestone_dependencies`
- **Evidence & Knowledge:** `documents`, `evidence`, `evidence_extractions`, `knowledge_chunks`
- **Intelligence & Governance:** `observations`, `findings`, `review_decisions`, `material_items`, `material_transactions`, `reports`
- **Orchestration & Quotas:** `agent_runs`, `agent_steps`, `model_response_cache`, `daily_usage_counters`

---

## 8. Testing, Evaluation & Verification Kit

- **Unit & Integration Suite (`pytest -v`):** Covers schedule variance, dependency cycle detection, deterministic risk scoring, material stock/data-gap logic, magic-byte upload validation, Pydantic schema rejection, full API vertical slice, and Gemini `429` graceful degradation.
- **Evaluation Fixtures ([data/evaluation-fixtures/cases.json](data/evaluation-fixtures/cases.json)):** 20 synthetic construction cases verified via:
  ```powershell
  cd services/api
  .\.venv\Scripts\python.exe -m app.ai.evaluation.run_eval
  ```
- **Interactive AI Verification Kit ([data/sample-project/](data/sample-project/HOW_TO_TEST_AI.md)):** Ready-to-upload sample site photos, spoken WAV voice memo, PDF specification, and schedule CSV.

---

## 9. Repository Structure

```text
SIteSense/
├── apps/web/                     # Next.js 14 + TypeScript + Tailwind architectural workspace
│   ├── app/                      # Landing (/), Login (/login), Workspace (/projects/[id])
│   ├── components/               # Geometric SVG logo mark & dual-typography wordmarks
│   ├── features/                 # Evidence, Inspector Modal, Review Queue, Progress, Materials, RAG, Reports
│   └── public/images/            # Architectural photography & SVG favicon assets
├── services/api/                 # FastAPI backend & LangGraph orchestration
│   ├── app/api/v1/               # Thin REST routers (auth, projects, evidence, workflows, reports)
│   ├── app/ai/                   # Gemini provider, embedding provider, RAG, LangGraph, prompts, eval
│   ├── app/db/                   # SQLAlchemy models, session, types, synthetic demo seeder
│   ├── app/ingestion/            # Magic-byte validator, Pillow/FFmpeg media, PDF/XLSX/CSV/DOCX parsers
│   ├── app/services/             # Deterministic construction math, audit log, ReportLab PDF builder
│   ├── app/storage/              # S3/MinIO & local filesystem storage backends
│   └── tests/                    # Pytest unit & integration suite
├── data/
│   ├── sample-project/           # Ready-to-test site photos, WAV audio, PDF spec, CSV schedule
│   └── evaluation-fixtures/      # 20 synthetic evaluation cases
├── docs/                         # Architecture & operations runbook
├── render.yaml                   # Render Blueprint (API + PostgreSQL)
└── netlify.toml                  # Optional Netlify config (Vercel uses Root Directory: apps/web)
```

---

## 10. Quick Start & Cloud Deployment (Render + Vercel)

### Option A: Local Development
1. **Configure `.env`:** Copy `.env.example` to `.env` and set `GEMINI_API_KEY` and `SECRET_KEY`.
2. **Backend API:**
   ```powershell
   cd services/api
   python -m venv .venv
   .\.venv\Scripts\pip.exe install -r requirements.txt
   .\.venv\Scripts\pytest.exe -v
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
3. **Frontend Web:**
   ```powershell
   cd apps/web
   npm install
   npm run dev
   ```
4. Open `http://localhost:3000` and click **Explore Riverside Complex** (or sign in as `pm@sitesense.demo` / `SiteSenseDemo!2026`).

### Option B: Cloud Deployment (Render + Vercel)
1. **Render (Backend API + PostgreSQL):** Deploy a Blueprint from [render.yaml](render.yaml) (or a Python Web Service with Root Directory `services/api`), and set `GEMINI_API_KEY` + `CORS_ORIGIN_REGEX=https://.*\.(vercel|netlify)\.app`. Verify `/health` returns `"gemini_configured": true`.
2. **Vercel (Frontend Web):** Import the repository, set **Root Directory** to `apps/web`, add `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com/api/v1` (no trailing slash), and deploy.
