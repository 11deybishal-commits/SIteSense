# SiteSense API Reference (`/api/v1`)

- **Auth**: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`
- **Projects & Schedule**: `GET/POST /projects`, `GET/PATCH /projects/{id}`, `GET/POST /projects/{id}/zones`, `GET/POST /projects/{id}/milestones`, `POST /projects/{id}/schedule/import`
- **Evidence & Documents**: `POST /projects/{id}/evidence/upload`, `GET /projects/{id}/evidence`, `GET /evidence/{id}`, `GET /evidence/{id}/file`, `GET /evidence/{id}/thumbnail`, `DELETE /evidence/{id}`, `POST /projects/{id}/documents/upload`, `GET /projects/{id}/documents`, `POST /documents/{id}/confirm`, `POST /documents/{id}/index`
- **Agent Workflows & Review**: `POST /projects/{id}/analysis-runs`, `GET /projects/{id}/analysis-runs`, `GET /analysis-runs/{id}`, `GET /analysis-runs/{id}/steps`, `POST /analysis-runs/{id}/cancel`, `GET /projects/{id}/findings`, `POST /findings/{id}/review`, `GET /usage-summary`
- **Intelligence & Reports**: `GET /projects/{id}/dashboard-summary`, `GET /projects/{id}/progress-trend`, `GET /projects/{id}/risk-register`, `GET /projects/{id}/material-summary`, `POST /projects/{id}/materials`, `POST /projects/{id}/material-transactions`, `GET /projects/{id}/site-diary`, `POST /projects/{id}/knowledge/search`, `POST/GET /projects/{id}/reports`, `GET /reports/{id}/download`
