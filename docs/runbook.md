# SiteSense Operations Runbook

## Environment Variables
Copy `.env.example` to `.env` and set:
- `SECRET_KEY` (long random string)
- `GROQ_API_KEY` (required for live vision, STT, and text reasoning; never placed in frontend)

## Handling Rate Limits (`rate_limited`)
If Groq returns HTTP 429 or the daily budget (`GROQ_DAILY_REQUEST_BUDGET`) is reached:
1. Uploaded evidence remains safely stored.
2. The `agent_run` is marked `rate_limited` with a readable error message.
3. Re-run analysis later or adjust `GROQ_DAILY_REQUEST_BUDGET` / `GROQ_MAX_CONCURRENT_REQUESTS`.
