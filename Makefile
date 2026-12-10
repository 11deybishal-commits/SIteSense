.PHONY: up down build logs api web test seed

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f

api:
	cd services/api && uvicorn app.main:app --reload --port 8000

web:
	cd apps/web && npm run dev

test:
	cd services/api && pytest -v

seed:
	cd services/api && python -m app.db.seed
