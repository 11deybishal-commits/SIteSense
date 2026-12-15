# How to Run and Verify SiteSense AI (`data/sample-project/`)

All sample files in this folder are ready to upload directly into SiteSense to test every AI capability end-to-end.

## Files in this Folder
- `sample_site_blockwork.jpg` — Synthetic site photograph for **Gemini Vision (`gemini-2.5-flash`)**
- `sample_site_safety.jpg` — Synthetic site photograph with exposed rebar & slab edge for **Vision + Safety/Quality Agent**
- `sample_voice_note.wav` — Spoken English WAV audio for **Gemini Audio Transcription (`gemini-2.5-flash`) + Text Extraction**
- `sample_spec_rev2.pdf` — Engineering specification PDF for **Gemini Embeddings (`gemini-embedding-001`, 384-dim) + RAG**
- `sample_schedule.csv` — Baseline schedule CSV for **Deterministic Schedule Import & Cycle Validation**

## Step-by-Step Verification Flow
1. **Sign In**: Open the web app (`/login`), click **Fill Demo PM Credentials**, and sign in to open **Riverside Residential Complex**.
2. **Test RAG & Citations (`Knowledge Base` tab)**:
   - Upload `sample_spec_rev2.pdf` (`Rev 2`), click **Upload & Index**, then click **Approve Revision**.
   - Search `"mortar mix ratio"` or `"rebar protective safety caps"` — verify the exact page-cited passage returns.
3. **Test Multimodal AI (`Evidence Center` → `Processing History` → `Review Queue` tabs)**:
   - Upload `sample_site_blockwork.jpg`, `sample_site_safety.jpg`, and `sample_voice_note.wav` tagged to `TA-F2-E` or `TB-F1-N`.
   - Select the uploaded items and click **Run Analysis**.
   - Watch **Processing History** as LangGraph runs `intake_node` → `supervisor_node` → `vision_node` → `stt_node` → `knowledge_node` → `progress_node` → `material_node` → `risk_safety_node` → `verifier_node` → `persist_node`, and check the **Daily Processing Quota** meter.
4. **Verify Human-in-the-Loop Governance (`Review Queue` tab)**:
   - Inspect the newly created `Pending Review` findings, view the linked photo/transcript in the Evidence Inspector, edit if needed, and click **Confirm**.
   - Check **Site Diary** and **Overview** to see confirmed items update project truth.
5. **Verify Schedule & PDF Report (`Progress & Schedule` & `PDF Reports` tabs)**:
   - Import `sample_schedule.csv` in **Progress & Schedule**.
   - Generate and download a PDF in **PDF Reports**.
