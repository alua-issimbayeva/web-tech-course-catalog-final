#!/bin/sh
# Container start (DEP-01): migrations, idempotent demo data, then one uvicorn process.
set -e
alembic upgrade head
python seed.py
exec uvicorn main:app --host 0.0.0.0 --port 8000
