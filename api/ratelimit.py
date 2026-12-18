"""A sliding-window limit stored in PostgreSQL (SEC-03, AI-04).

Each counted attempt is a row in rate_events. A limit "N per window" is reached
when N rows with the key are younger than the window; Retry-After is the moment
the oldest of them leaves the window. Rows older than the window are deleted
when the key is touched, so the table stays small.
"""

import math
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from models import RateEvent
from services import ServiceError


def _window_start(window: timedelta) -> datetime:
    return datetime.now(UTC) - window


def check(db: Session, key: str, limit: int, window: timedelta) -> None:
    """Raise rate-limited if the key already has `limit` attempts in the window."""
    start = _window_start(window)
    count, oldest = db.execute(
        select(func.count(), func.min(RateEvent.created_at)).where(
            RateEvent.key == key, RateEvent.created_at > start
        )
    ).one()
    if count >= limit:
        retry_after = max(1, math.ceil((oldest + window - datetime.now(UTC)).total_seconds()))
        raise ServiceError(
            "rate-limited", "Too many attempts, try again later", retry_after=retry_after
        )


def hit(db: Session, key: str, window: timedelta) -> None:
    """Count one attempt (and forget the ones that left the window)."""
    db.execute(
        delete(RateEvent).where(RateEvent.key == key, RateEvent.created_at <= _window_start(window))
    )
    db.add(RateEvent(key=key))
    db.commit()


def reset(db: Session, key: str) -> None:
    db.execute(delete(RateEvent).where(RateEvent.key == key))
    db.commit()
