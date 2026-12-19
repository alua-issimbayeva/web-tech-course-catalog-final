#!/bin/sh
# Container start (DEP-01): migrations, idempotent demo data, then one uvicorn process.
set -e
alembic upgrade head
python seed.py
# embeddings of new and changed courses; never stops the start (AI-05)
python reindex.py || true
# one process: the WebSocket connections and the tickets live in its memory
exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
