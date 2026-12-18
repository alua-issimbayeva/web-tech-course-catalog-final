"""GET /health for the Docker healthcheck (DEP-01)."""

from fastapi import APIRouter
from sqlalchemy import text

from auth import SessionDep
from problem import errors

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    summary="Liveness and database check",
    responses=errors("503 service-unavailable"),
)
def health(db: SessionDep) -> dict:
    # an unavailable database raises OperationalError -> 503 in problem.py
    db.execute(text("SELECT 1"))
    return {"status": "ok"}
