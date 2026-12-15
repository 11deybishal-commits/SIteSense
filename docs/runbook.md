# SiteSense Operations Runbook

## Environment Variables
Copy `.env.example` to `.env` and set:
- `SECRET_KEY` (long random string)
- `GEMINI_API_KEY` (required for live vision, audio transcription, text reasoning, and Gemini embeddings; never placed in frontend)

## Handling Rate Limits (`rate_limited`)
If Gemini returns HTTP 429 or the daily budget (`GEMINI_DAILY_REQUEST_BUDGET`) is reached:
1. Uploaded evidence remains safely stored.
2. The `agent_run` is marked `rate_limited` with a readable error message.
3. Re-run analysis later or adjust `GEMINI_DAILY_REQUEST_BUDGET` / `GEMINI_MAX_CONCURRENT_REQUESTS`.
