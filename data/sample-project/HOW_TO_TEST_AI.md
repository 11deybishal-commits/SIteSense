# How to Run and Verify SiteSense AI (`data/sample-project/`)

All sample files in this folder are ready to upload directly into SiteSense to test every AI capability end-to-end.

## Files in this Folder
- `sample_site_blockwork.jpg` — Synthetic site photograph for **Groq Vision (`qwen/qwen3.8-27b`)**
- `sample_site_safety.jpg` — Synthetic site photograph with exposed rebar & slab edge for **Vision + Safety/Quality Agent**
- `sample_voice_note.wav` — Spoken English WAV audio for **Groq Whisper (`whisper-large-v3-turbo`) + Text Extraction (`openai/gpt-oss-20b`)**
- `sample_spec_rev2.pdf` — Engineering specification PDF for **Local Hugging Face Embeddings (`all-MiniLM-L6-v2`) + RAG**
- `sample_schedule.csv` — Baseline schedule CSV for **Deterministic Schedule Import & Cycle Validation**

## Step-by-Step Verification Flow
1. **Sign In**: Open the web app (`/login`), click **Use Demo PM Credentials**, and sign in to open **Riverside Residential Complex**.
2. **Test Local RAG & Citations (`Knowledge Base` tab)**:
   - Upload `sample_spec_rev2.pdf` (`Rev 2`), click **Upload & Index**, then click **Approve Revision**.
   - Search `"mortar mix ratio"` or `"rebar protective safety caps"` — verify the exact page-cited passage returns.
3. **Test Multimodal AI (`Evidence Upload` → `Agent Activity` → `Review` tabs)**:
   - Upload `sample_site_blockwork.jpg`, `sample_site_safety.jpg`, and `sample_voice_note.wav` tagged to `TA-F2-E` or `TB-F1-N`.
   - Select the uploaded items and click **Run AI Analysis**.
   - Watch **Agent Activity** as LangGraph runs `intake_node` → `supervisor_node` → `vision_node` → `stt_node` → `knowledge_node` → `progress_node` → `material_node` → `risk_safety_node` → `verifier_node` → `persist_node`, and check the **Daily Groq Quota** counters.
4. **Verify Human-in-the-Loop Governance (`Review` tab)**:
   - Inspect the newly created `AI Suggested (Pending Review)` findings, view the linked photo/transcript in the Evidence Inspector, edit if needed, and click **Confirm**.
   - Check **Site Diary** and **Overview** to see confirmed items update project truth.
5. **Verify Schedule & PDF Report (`Progress` & `Reports` tabs)**:
   - Import `sample_schedule.csv` in **Progress**.
   - Generate and download a PDF in **Reports**.
