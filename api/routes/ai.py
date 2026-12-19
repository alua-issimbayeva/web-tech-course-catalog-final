"""The AI assistant: recommendations, answers from the catalog, search by meaning.

Signed-in users only, 10 requests a minute per user across all three (AI-04).
"""

from typing import Annotated

from fastapi import APIRouter, Query

import assistant
from auth import CurrentUser, SessionDep
from problem import errors
from schemas import AskIn, AskOut, RecommendIn, RecommendOut, SourceOut

router = APIRouter(tags=["ai"])

AI_ERRORS = ("401", "422", "429 rate-limited", "502 ai-bad-response", "503 ai-unavailable")


@router.post(
    "/ai/recommend",
    response_model=RecommendOut,
    summary="Courses for the student's interests (AI-02)",
    responses=errors(*AI_ERRORS, "404 course-not-found"),
)
def recommend(body: RecommendIn, user: CurrentUser, db: SessionDep):
    return assistant.recommend(db, user, body.interests)


@router.post(
    "/ai/ask",
    response_model=AskOut,
    summary="An answer from the catalog, with its sources (AI-07)",
    responses=errors(*AI_ERRORS),
)
def ask(body: AskIn, user: CurrentUser, db: SessionDep):
    return assistant.ask(db, user, body.question)


@router.get(
    "/search",
    response_model=list[SourceOut],
    summary="Courses by meaning, best first (AI-06)",
    responses=errors("401", "422", "429 rate-limited", "503 ai-unavailable"),
)
def search(
    user: CurrentUser,
    db: SessionDep,
    q: Annotated[str, Query(min_length=2, max_length=200)],
    limit: Annotated[int, Query(ge=1, le=10)] = 5,
):
    return assistant.search(db, user, q.strip(), limit)
