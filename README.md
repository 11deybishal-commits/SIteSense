# SiteSense — Multimodal Construction Intelligence Platform

> **Convert site photographs, field voice memos, engineering drawings, BOQs, and baseline schedules into evidence-backed progress insights, explainable risk scores, and audit-ready PDF reports—governed by human engineering review.**

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI%20%2B%20SQLAlchemy-009688?style=flat-square)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2014%20%2B%20TypeScript-000000?style=flat-square)](https://nextjs.org/)
[![LangGraph](https://img.shields.io/badge/Orchestration-LangGraph-1C3C3C?style=flat-square)](https://langchain-ai.github.io/langgraph/)
[![Groq](https://img.shields.io/badge/Inference-Groq%20Vision%20%26%20Whisper-F55036?style=flat-square)](https://groq.com/)
[![HuggingFace](https://img.shields.io/badge/Embeddings-Local%20all--MiniLM--L6--v2-FFD21E?style=flat-square)](https://www.sbert.net/)

> **Advisory Disclaimer:** SiteSense is a project management and field-verification support tool. It is **not** a certified structural inspection, safety compliance certification, or autonomous payment/approval system.

### Link
https://sitesense11.netlify.app/
---

## Table of Contents
1. [Problem Statement & Core Philosophy](#1-problem-statement--core-philosophy)
2. [System Design & Architecture](#2-system-design--architecture)
3. [LangGraph Multi-Agent Orchestration](#3-langgraph-multi-agent-orchestration)
4. [Deterministic Engineering & Risk Engine](#4-deterministic-engineering--risk-engine)
5. [Local RAG & Revision Governance](#5-local-rag--revision-governance)
6. [Reliability, Security & Free-Tier Safeguards](#6-reliability-security--free-tier-safeguards)
7. [Database Schema](#7-database-schema)
8. [Evaluation & Testing](#8-evaluation--testing)
9. [Project Structure](#9-project-structure)
10. [Quick Start (Local & Cloud Deployment)](#10-quick-start-local--cloud-deployment)

---

## 1. Problem Statement & Core Philosophy

Construction teams generate fragmented evidence daily across site photographs, voice notes, drawings, BOQ spreadsheets, stock registers, and baseline schedules. Manually reconciling what was planned against what happened on site delays risk detection.

**SiteSense** solves this with three strict engineering boundaries:
1. **Evidence-First Provenance:** Every AI observation and risk finding links back to stored evidence IDs, file hashes, page/row coordinates, and extraction metadata.
2. **Deterministic Math, Probabilistic Interpretation:** LLMs interpret unstructured visual/audio/text evidence; **tested Python functions** compute dates, schedule variance, dependency cycles, BOQ stock shortages, and risk scores.
3. **Human-in-the-Loop Governance:** AI findings remain `pending_review` until an authorized user confirms, edits, or rejects them. Only human reviewers can mark a milestone `completed_confirmed`.

---

## 2. System Design & Architecture

```mermaid
flowchart TB
    U[Project Manager / Site Engineer] --> UI[Next.js 14 Web Workspace]
    UI -->|JWT + REST /api/v1| API[FastAPI Backend]
    API --> AUTH[RBAC & Org Isolation]
    API --> DB[(PostgreSQL + pgvector / SQLite Dev)]
    API --> OBJ[(S3 / MinIO / Local Storage)]
    API --> Q[Redis + RQ / Inline Worker]
    Q --> WORKER[Background Workflow Runner]
    WORKER --> GRAPH[LangGraph Supervisor]

    GRAPH --> INTAKE[Evidence Intake & Validation]
    INTAKE --> DOC[PDF / XLSX / CSV / DOCX Parser]
    INTAKE --> AUDIO[FFmpeg + Groq Whisper STT]
    INTAKE --> VISION[Pillow + FFmpeg + Groq Vision]

    GRAPH --> KNOW[Knowledge / RAG Retrieval]
    KNOW --> HF[Local HF all-MiniLM-L6-v2]
    HF --> DB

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

### Technology Stack
| Layer | Technology | Responsibility |
|---|---|---|
| **Frontend** | Next.js 14, TypeScript, Tailwind CSS | Multi-view construction operations workspace |
| **Backend API** | Python, FastAPI, Pydantic v2 | Auth/RBAC, file validation, projects, review APIs |
| **Orchestration** | LangGraph (`StateGraph`) | Modality-aware routing, bounded repair, step tracing |
| **Hosted Inference** | Groq API (`qwen/qwen3.8-27b`, `whisper-large-v3-turbo`, `openai/gpt-oss-20b`) | Vision inspection, speech-to-text, structured note synthesis |
| **Local Embeddings** | Hugging Face `sentence-transformers/all-MiniLM-L6-v2` (CPU) | Zero-cost local 384-dim embeddings (no paid HF Inference Providers) |
| **Database & Vector** | PostgreSQL + `pgvector` (SQLite fallback for local dev) | Relational project records, audit logs, vector retrieval |
| **Media & Docs** | PyMuPDF, openpyxl, python-docx, Pillow, imagehash, FFmpeg | Magic-byte validation, perceptual hashing, frame sampling, parsing |
| **Reports** | ReportLab | Server-side PDF weekly progress & risk deliverables |

---

## 3. LangGraph Multi-Agent Orchestration

Instead of invoking every LLM on every upload, the **Supervisor** inspects the evidence manifest and activates only the required nodes:

```mermaid
flowchart TD
    START([Start]) --> INTAKE[intake_node: Load evidence manifest & zones]
    INTAKE --> SUP[supervisor_node: Build modality execution plan]
    SUP --> VIS[vision_node: Groq Vision if image/video]
    VIS --> STT[stt_node: FFmpeg + Groq Whisper + Text JSON if audio]
    STT --> DOC[document_node: PyMuPDF/XLSX/CSV/DOCX if document]
    DOC --> KNOW[knowledge_node: Local HF + pgvector hybrid search]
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
- **Graceful Degradation:** On HTTP 429 or daily budget exhaustion, uploaded evidence remains safely persisted and the run transitions to `rate_limited` with the exact error surfaced in the UI.

---

## 4. Deterministic Engineering & Risk Engine

All quantitative calculations live in [construction_logic.py](services/api/app/services/construction_logic.py):

1. **Schedule Variance:**
   $$\text{finish\_variance\_days} = \text{actual\_or\_today\_date} - \text{planned\_finish\_date}$$
   When `actual_finish` is absent, variance is explicitly flagged as an estimate (`variance_is_estimate = True`).
2. **Schedule Cycle & Dependency Validation:**
   CSV baseline imports validate unique `task_code`s, existing predecessors, non-self-loops, and run DFS cycle detection before persistence.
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

## 5. Local RAG & Revision Governance

1. Documents are parsed with provenance (`page_number`, `sheet_name`, `row_number`) and split into ~450-word chunks with 75-word overlap ([chunker.py](services/api/app/ai/rag/chunker.py)).
2. Embeddings are generated **locally on CPU** using `sentence-transformers/all-MiniLM-L6-v2` ([hf_embeddings.py](services/api/app/ai/providers/hf_embeddings.py)) and deduplicated by `sha256` chunk hash.
3. Approving a new revision (`POST /api/v1/documents/{id}/confirm`) automatically marks prior revisions of the same document `superseded` (`is_active = False`) so outdated specs never pollute active retrieval.
4. Hybrid retrieval combines metadata filtering, cosine similarity, and lexical keyword boost ([retriever.py](services/api/app/ai/rag/retriever.py)).

---

## 6. Reliability, Security & Free-Tier Safeguards

- **Upload Hardening:** Enforces file size limits, extension allowlist, actual file **magic-byte signature verification**, and SHA-256 duplicate rejection ([validator.py](services/api/app/ingestion/validator.py)).
- **Private Storage:** Original files, working copies, thumbnails, and PDF reports are served only through authenticated endpoints—never exposed publicly.
- **Groq Quota & Retry Guardrails ([groq_provider.py](services/api/app/ai/providers/groq_provider.py)):**
  - Concurrency semaphore (`GROQ_MAX_CONCURRENT_REQUESTS=2`)
  - Daily request budget (`GROQ_DAILY_REQUEST_BUDGET=150`) persisted in `daily_usage_counters`
  - Per-workflow model call cap (`GROQ_MAX_CALLS_PER_WORKFLOW=8`)
  - Persistent SHA-256 response cache (`sha256(content_hash + prompt_version + model_id)`)
  - Exponential backoff with jitter respecting `Retry-After` headers; never retries 400/401/403/404 errors.

---

## 7. Database Schema

22 normalized relational tables + vector store in [models.py](services/api/app/db/models.py):
- **Identity & Access:** `organisations`, `users`, `memberships`, `audit_logs`
- **Project Hierarchy:** `projects`, `sites`, `zones`, `work_packages`, `milestones`, `milestone_dependencies`
- **Evidence & Knowledge:** `documents`, `evidence`, `evidence_extractions`, `knowledge_chunks`
- **Intelligence & Governance:** `observations`, `findings`, `review_decisions`, `material_items`, `material_transactions`, `reports`
- **Orchestration & Quotas:** `agent_runs`, `agent_steps`, `model_response_cache`, `daily_usage_counters`

---

## 8. Evaluation & Testing

- **Unit & Integration Tests (`pytest -v`):** Covers schedule variance, dependency cycle detection, deterministic risk scoring, material stock/data-gap logic, magic-byte upload validation, Pydantic schema rejection, full API vertical slice, and Groq 429 graceful degradation.
- **Evaluation Fixtures ([data/evaluation-fixtures/cases.json](data/evaluation-fixtures/cases.json)):** 20 synthetic construction cases verified via:
  ```powershell
  cd services/api
  .\.venv\Scripts\python.exe -m app.ai.evaluation.run_eval
  ```
- **Interactive AI Verification Kit ([data/sample-project/](data/sample-project/HOW_TO_TEST_AI.md)):** Ready-to-upload sample site images, spoken WAV voice memo, PDF specification, and schedule CSV.

---

## 9. Project Structure

```text
sitesense/
├── apps/web/                     # Next.js 14 + TypeScript + Tailwind frontend
│   ├── app/                      # Landing (/), Login (/login), Workspace (/projects/[id])
│   ├── components/               # BrandLogo & mixed-typography wordmarks
│   ├── features/                 # Evidence, Inspector Modal, Review Queue, Progress, Materials, RAG, Reports
│   └── public/images/            # Custom logo & landing hero assets
├── services/api/                 # FastAPI backend & LangGraph orchestration
│   ├── app/api/v1/               # Thin REST routers
│   ├── app/ai/                   # Groq provider, local HF embeddings, RAG, LangGraph, prompts, eval
│   ├── app/db/                   # SQLAlchemy models, session, types, synthetic demo seeder
│   ├── app/ingestion/            # Magic-byte validator, Pillow/FFmpeg media, PDF/XLSX/CSV/DOCX parsers
│   ├── app/services/             # Deterministic construction math, audit log, ReportLab PDF builder
│   ├── app/storage/              # S3/MinIO & local filesystem storage backends
│   └── tests/                    # Pytest unit & integration suite
├── data/
│   ├── sample-project/           # Ready-to-test site photos, WAV audio, PDF spec, CSV schedule
│   └── evaluation-fixtures/      # 20 synthetic evaluation cases
├── docs/                         # Architecture, API, and operations runbook
├── render.yaml                   # Render Blueprint (API + PostgreSQL)
├── netlify.toml                  # Netlify Next.js deployment config
└── docker-compose.yml            # Full Docker stack (Postgres/pgvector, Redis, MinIO, API, Worker, Web)
```

---

## 10. Quick Start (Local & Cloud Deployment)

### Option A: Local Development (Without Docker)
1. **Configure `.env`:** Copy `.env.example` to `.env` and set `GROQ_API_KEY`.
2. **Backend API:**
   ```powershell
   cd services/api
   python -m venv .venv
   .\.venv\Scripts\pip.exe install --extra-index-url https://download.pytorch.org/whl/cpu -r requirements.txt
   .\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
   ```
3. **Frontend Web:**
   ```powershell
   cd apps/web
   npm install
   npm run dev
   ```
4. Open `http://localhost:3000` and click **Explore Riverside Complex** (or sign in as `pm@sitesense.demo` / `SiteSenseDemo!2026`).

### Option B: Cloud Deployment (Render + Netlify)
1. **Render:** Create a Blueprint from `render.yaml` and attach `GROQ_API_KEY`.
2. **Netlify:** Import the repository (`netlify.toml` sets `base = "apps/web"`), add `NEXT_PUBLIC_API_URL=https://<your-render-app>.onrender.com/api/v1`, and deploy.
3. *(Optional)* **Docker Compose:** `docker compose up -d --build` for full Postgres + pgvector, Redis + RQ worker, and MinIO.
