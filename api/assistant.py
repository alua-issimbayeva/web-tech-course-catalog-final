"""AI services: embeddings, search, recommendations and answers (AI-02, AI-05..AI-07).

Like services.py, this knows nothing about HTTP. The model sees only the public
fields of courses (id, title, description, credits, level): no names, no e-mail,
no tokens (AI-03). Every answer is checked here before anyone sees it.
"""

import hashlib
import json
import logging
from datetime import timedelta

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

import ratelimit
from ai import client, prompt, words
from config import settings
from errors import ServiceError
from models import Course, CourseEmbedding, Enrollment, User

log = logging.getLogger("catalog.ai")

# AI-04: /ai/recommend, /ai/ask and /search share one budget per user
AI_LIMIT = 10
AI_WINDOW = timedelta(minutes=1)
CANDIDATES = 8  # courses offered to the model for recommendations
SOURCES = 4  # courses an answer may be built from (AI-07)
NO_MATCH = "There are no suitable courses in the catalog"
# below this, two courses share nothing but noise (see docs/ARCHITECTURE.md)
SIMILAR_MIN_SCORE = 0.1


def count_request(db: Session, user: User) -> None:
    key = f"ai:{user.id}"
    ratelimit.check(db, key, AI_LIMIT, AI_WINDOW)
    ratelimit.hit(db, key, AI_WINDOW)


# --- embeddings (AI-05) ------------------------------------------------------------


def course_text(course: Course) -> str:
    """What a course's vector is built from: title, description and level."""
    return f"{course.title}. {course.title}. {course.description} Level: {course.level}."


def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def refresh_embeddings(db: Session, course_ids: list[str] | None = None) -> int:
    """Compute missing and outdated vectors (other text or other model); return how many."""
    stmt = select(Course, CourseEmbedding).outerjoin(CourseEmbedding)
    if course_ids is not None:
        stmt = stmt.where(Course.id.in_(course_ids))
    stale = []
    for course, stored in db.execute(stmt).all():
        text = course_text(course)
        digest = content_hash(text)
        outdated = stored is None or stored.content_hash != digest
        if outdated or stored.model != client.embedding_model:
            stale.append((course.id, text, digest))
    if not stale:
        return 0
    vectors = client.embed([text for _, text, _ in stale])
    for (course_id, _, digest), vector in zip(stale, vectors, strict=True):
        row = {
            "course_id": course_id,
            "model": client.embedding_model,
            "content_hash": digest,
            "embedding": vector,
        }
        upsert = pg_insert(CourseEmbedding).values(**row)
        db.execute(
            upsert.on_conflict_do_update(
                index_elements=[CourseEmbedding.course_id],
                set_={**row, "updated_at": upsert.excluded.updated_at},
            )
        )
    db.commit()
    return len(stale)


def refresh_quietly(db: Session, course_id: str) -> None:
    """After a course is saved: a failed computation never undoes the save (AI-05)."""
    try:
        refresh_embeddings(db, [course_id])
    except Exception as error:
        db.rollback()
        log.warning("embedding of course %s not updated: %s", course_id, type(error).__name__)


def similar_to(
    db: Session, text: str, limit: int, min_score: float | None, exclude: set[str] = frozenset()
) -> list[tuple[Course, float]]:
    """Courses by cosine similarity to a text, best first; only this model's vectors."""
    vector = client.embed([text])[0]
    distance = CourseEmbedding.embedding.cosine_distance(vector)
    stmt = (
        select(Course, (1 - distance).label("score"))
        .join(CourseEmbedding)
        .where(CourseEmbedding.model == client.embedding_model)
        .order_by(distance, Course.id)
    )
    if exclude:
        stmt = stmt.where(Course.id.not_in(exclude))
    if min_score is not None:
        stmt = stmt.where(1 - distance >= min_score)
    return [(course, float(score)) for course, score in db.execute(stmt.limit(limit)).all()]


def public_fields(course: Course) -> dict:
    """The only course data that may reach the model (AI-03)."""
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "credits": course.credits,
        "level": course.level,
    }


def source(course: Course, score: float) -> dict:
    return {"course_id": course.id, "title": course.title, "score": round(score, 4)}


# --- similar courses (extra feature) ---------------------------------------------------


def similar_courses(db: Session, course_id: str, limit: int) -> list[dict]:
    """Courses closest to this one by their stored vectors, best first.

    Nothing is embedded here: the course's own vector is already in the table, so
    no model is called (it works the same in mock and live) and the route is not
    counted against the AI limit. The course itself is never in the result.
    """
    if db.get(Course, course_id) is None:
        raise ServiceError("course-not-found", "Course not found")
    own = db.scalar(
        select(CourseEmbedding.embedding).where(
            CourseEmbedding.course_id == course_id,
            CourseEmbedding.model == client.embedding_model,
        )
    )
    if own is None:  # not computed yet: reindex.py will catch up
        return []
    distance = CourseEmbedding.embedding.cosine_distance(own)
    stmt = (
        select(Course, (1 - distance).label("score"))
        .join(CourseEmbedding)
        .where(CourseEmbedding.model == client.embedding_model, Course.id != course_id)
        # only courses that have something in common: a score above zero
        .where(1 - distance > SIMILAR_MIN_SCORE)
        .order_by(distance, Course.id)
        .limit(limit)
    )
    return [
        {
            "course_id": course.id,
            "title": course.title,
            "level": course.level,
            "score": round(float(score), 4),
        }
        for course, score in db.execute(stmt).all()
    ]


# --- search (AI-06) ----------------------------------------------------------------


def search(db: Session, user: User, query: str, limit: int) -> list[dict]:
    """Courses by meaning above SEARCH_MIN_SCORE. No chat model is called."""
    count_request(db, user)
    found = similar_to(db, query, limit, settings.search_min_score)
    return [source(course, score) for course, score in found]


# --- recommendations (AI-02) ---------------------------------------------------------


class ModelRecommendation(BaseModel):
    course_id: str
    reason: str


class ModelRecommendations(BaseModel):
    """What the model is asked for; loose on purpose, checked below."""

    recommendations: list[ModelRecommendation]


class Recommendation(BaseModel):
    course_id: str
    reason: str = Field(min_length=1, max_length=300)


class Recommendations(BaseModel):
    recommendations: list[Recommendation] = Field(min_length=1, max_length=5)


def check_recommendations(answer: ModelRecommendations, allowed: set[str]) -> list[dict]:
    """The server's own check of the model's answer: schema, known courses, no repeats."""
    try:
        checked = Recommendations.model_validate(answer.model_dump())
    except ValidationError as error:
        raise ServiceError("ai-bad-response", "The AI answer did not match the schema") from error
    ids = [item.course_id for item in checked.recommendations]
    if len(set(ids)) != len(ids) or not set(ids) <= allowed:
        raise ServiceError("ai-bad-response", "The AI recommended unknown or repeated courses")
    return [item.model_dump() for item in checked.recommendations]


def enrolled_ids(db: Session, user: User) -> set[str]:
    if user.student_id is None:
        return set()
    stmt = select(Enrollment.course_id).where(Enrollment.student_id == user.student_id)
    return set(db.scalars(stmt))


def mock_recommendations(interests: str, candidates: list[tuple[Course, float]]) -> list[dict]:
    """Deterministic: the closest courses that share words with the interests."""
    wanted = set(words(interests))
    result = []
    for course, _ in candidates:
        shared = [word for word in dict.fromkeys(words(course_text(course))) if word in wanted]
        if shared:
            reason = f"Matches your interest in {', '.join(shared[:3])}."
            result.append({"course_id": course.id, "reason": reason})
        if len(result) == 3:
            break
    if not result:  # nothing in common: still one suggestion, said honestly
        course = candidates[0][0]
        article = "an" if course.level[0] in "aeiou" else "a"
        reason = f"Nothing matched your words closely; {article} {course.level} course to explore."
        result.append({"course_id": course.id, "reason": reason})
    return result


def catalog_json(courses: list[tuple[Course, float]]) -> str:
    return json.dumps([public_fields(course) for course, _ in courses], ensure_ascii=False)


def recommend(db: Session, user: User, interests: str) -> dict:
    count_request(db, user)
    # courses the student already takes are never offered (AI-02)
    candidates = similar_to(db, interests, CANDIDATES, None, exclude=enrolled_ids(db, user))
    if not candidates:
        raise ServiceError("course-not-found", "There are no courses left to recommend")

    if client.mode == "mock":
        items = mock_recommendations(interests, candidates)
    else:
        catalog = catalog_json(candidates)
        allowed = {course.id for course, _ in candidates}
        for attempt in (1, 2):  # an invalid answer gets one more try, then 502
            try:
                answer = client.complete(
                    prompt("advisor"),
                    # the catalog and the student's words are data in their own
                    # messages, never pasted into the instruction (AI-03)
                    [f"Catalog (JSON):\n{catalog}", f"Student's interests:\n{interests}"],
                    ModelRecommendations,
                )
                items = check_recommendations(answer, allowed)
                break
            except ServiceError as error:
                if error.code != "ai-bad-response" or attempt == 2:
                    raise
    return {"recommendations": items, "mode": client.mode, "model": client.chat_model}


# --- answers from the catalog (AI-07) --------------------------------------------------


class ModelAnswer(BaseModel):
    answer: str
    course_ids: list[str]


def mock_answer(found: list[tuple[Course, float]]) -> str:
    parts = []
    for course, _ in found:
        first = course.description.split(". ")[0].rstrip(".")
        parts.append(f"{course.title} ({course.level}, {course.credits} credits): {first}.")
    return "These courses in the catalog match your question. " + " ".join(parts)


def ask(db: Session, user: User, question: str) -> dict:
    count_request(db, user)
    found = similar_to(db, question, SOURCES, settings.search_min_score)
    if not found:
        # nothing to answer from: a fixed phrase, and the model is not called
        return {"answer": NO_MATCH, "sources": [], "mode": client.mode, "model": client.chat_model}

    if client.mode == "mock":
        answer, cited = mock_answer(found), [course.id for course, _ in found]
    else:
        catalog = catalog_json(found)
        for attempt in (1, 2):
            try:
                reply = client.complete(
                    prompt("catalog_answer"),
                    [f"Courses found (JSON):\n{catalog}", f"Question:\n{question}"],
                    ModelAnswer,
                )
                if not 1 <= len(reply.answer) <= 2000:
                    raise ServiceError("ai-bad-response", "The AI answer had a bad length")
                answer, cited = reply.answer, reply.course_ids
                break
            except ServiceError as error:
                if error.code != "ai-bad-response" or attempt == 2:
                    raise
    # sources are only courses that were found: other ids from the model are dropped
    found_ids = {course.id for course, _ in found}
    kept = [course_id for course_id in dict.fromkeys(cited) if course_id in found_ids]
    sources = [source(course, score) for course, score in found if course.id in kept] or [
        source(course, score) for course, score in found
    ]
    return {"answer": answer, "sources": sources, "mode": client.mode, "model": client.chat_model}
