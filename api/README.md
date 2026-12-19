# api

The backend: FastAPI with REST and GraphQL (Strawberry), SQLAlchemy 2 on PostgreSQL,
Alembic migrations, and JWT sign-in with Argon2id password hashes. The usual way to run
it is Docker Compose from the repository root. This page covers working on it directly.

## Layout

| File | What it does |
|------|--------------|
| `main.py` | the application: routers, CORS, error handlers, GraphQL at `/graphql` |
| `config.py` | settings from `../.env`, then `.env`; refuses to start with a missing or weak `SECRET_KEY` |
| `services.py` | the rules: registration, enrollment, course and lesson management, progress. REST and GraphQL both call it, and it knows nothing about HTTP |
| `routes/` | REST routes, thin: parse, call a service, shape the answer |
| `graphql_api.py` | GraphQL types, permissions and DataLoaders |
| `auth.py`, `security.py` | the current user from the token, role checks, hashing and tokens |
| `problem.py`, `errors.py` | every error as `application/problem+json` |
| `ratelimit.py` | the sign-in and AI limits, counted in the `rate_events` table |
| `ai.py` | the AI client: mock (hashed bag of words) or live (OpenAI), with timeouts and logging |
| `assistant.py`, `prompts/` | embeddings, search, recommendations and answers from the catalog; the system prompts |
| `reindex.py` | computes missing and outdated course embeddings; the container runs it on start |
| `realtime.py`, `routes/ws.py` | WebSocket tickets and the connection hub for live updates |
| `videos.py` | streaming upload with signature checks, file names, deletion |
| `models.py`, `db.py`, `alembic/` | tables, constraints and migrations |
| `seed.py` | idempotent demo data (development) or the first administrator (production) |
| `counter.py` | the `X-SQL-Queries` header used by the N+1 checks |

## Running without Docker

You need Python 3.13 and PostgreSQL 18 with the pgvector extension available. You can use the database from Compose by
publishing its port, or a local server with its own role and database.

```bash
python -m venv ../.venv
../.venv/Scripts/activate            # macOS/Linux: source ../.venv/bin/activate
pip install -r requirements-dev.txt
```

Settings are read from `../.env` (the root file copied from `.env.example`) and then
from `api/.env`, whose values win. Put the local differences in `api/.env`:

```bash
DATABASE_URL=postgresql+psycopg://catalog:catalog-dev-password@localhost:5432/course_catalog
VIDEO_DIR=./data/videos
```

Then:

```bash
alembic upgrade head     # the schema
python seed.py           # demo data; running it again changes nothing
python reindex.py        # course embeddings for search and the assistant
fastapi dev main.py      # http://localhost:8000/docs
```

## Before a commit

```bash
ruff check .                  # lint (the rules are in ruff.toml)
alembic check                 # the models and the migrations agree
python ../check_all.py        # against a running stack
```

A schema change is always a new migration: `alembic revision --autogenerate -m "..."`.
Autogenerate misses CHECK constraints, so write those into the migration by hand.
