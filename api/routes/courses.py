"""The catalog: public reads and the like (FR-01, FR-02, API-02)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy import func, select

import assistant
import services
from auth import AdminUser, CurrentUser, SessionDep
from models import Course, Enrollment
from problem import errors
from schemas import (
    CourseIn,
    CourseOut,
    CourseStats,
    CourseUpdate,
    Level,
    SimilarCourseOut,
    Sort,
)

router = APIRouter(tags=["courses"])


def pagination(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> dict:
    return {"offset": (page - 1) * page_size, "limit": page_size}


@router.get(
    "/courses",
    response_model=list[CourseOut],
    summary="The course catalog: filter, sort, page",
    responses=errors("422"),
)
def list_courses(
    response: Response,
    db: SessionDep,
    is_elective: bool | None = None,
    # an allowlist: level=x and sort=x give 422 (FR-01, SEC-04)
    level: Level | None = None,
    sort: Sort = "popular",
    q: Annotated[str | None, Query(max_length=100)] = None,
    p: dict = Depends(pagination),
):
    courses, total = services.list_courses(
        db, is_elective=is_elective, level=level, q=q, sort=sort, **p
    )
    # the browser reads it only because CORS lists it in expose_headers
    response.headers["X-Total-Count"] = str(total)
    return courses


@router.get(
    "/courses/{course_id}",
    response_model=CourseOut,
    summary="One course",
    responses=errors("404 course-not-found", "422"),
)
def get_course(course_id: str, db: SessionDep):
    return services.course_detail(db, course_id)


@router.get(
    "/courses/{course_id}/similar",
    response_model=list[SimilarCourseOut],
    summary="Courses similar to this one, by their embeddings (for everyone)",
    responses=errors("404 course-not-found", "422"),
)
def similar_courses(
    course_id: str, db: SessionDep, limit: Annotated[int, Query(ge=1, le=10)] = 4
):
    # no model is called: the vectors are already stored (AI-05)
    return assistant.similar_courses(db, course_id, limit)


@router.post(
    "/courses/{course_id}/like",
    response_model=CourseOut,
    summary="Like a course (signed-in)",
    responses=errors("401", "404 course-not-found"),
)
def like_course(course_id: str, db: SessionDep, user: CurrentUser):
    services.like_course(db, course_id)
    return services.course_detail(db, course_id)


@router.post(
    "/courses",
    response_model=CourseOut,
    status_code=201,
    summary="Create a course (admin)",
    responses=errors("401", "403", "409 course-id-taken", "422"),
)
def create_course(data: CourseIn, db: SessionDep, _: AdminUser):
    course = services.create_course(db, data.model_dump())
    return services.course_detail(db, course.id)


@router.put(
    "/courses/{course_id}",
    response_model=CourseOut,
    summary="Edit a course; the id does not change (admin)",
    responses=errors("401", "403", "404 course-not-found", "422"),
)
def update_course(course_id: str, data: CourseUpdate, db: SessionDep, _: AdminUser):
    services.update_course(db, course_id, data.model_dump())
    return services.course_detail(db, course_id)


@router.delete(
    "/courses/{course_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a course without enrollments, with its lessons (admin)",
    responses=errors("401", "403", "404 course-not-found", "409 course-has-enrollments"),
)
def delete_course(course_id: str, db: SessionDep, _: AdminUser):
    services.delete_course(db, course_id)


@router.get(
    "/stats/courses",
    response_model=list[CourseStats],
    summary="The number of enrolled students per course",
)
def course_stats(db: SessionDep):
    # LEFT JOIN keeps courses without enrollments; count(Enrollment.id), not
    # count(*), so that such a course gets 0 rather than 1
    enrolled = func.count(Enrollment.id).label("enrolled")
    stmt = (
        select(Course.id.label("course_id"), enrolled)
        .outerjoin(Course.enrollments)
        .group_by(Course.id)
        .order_by(enrolled.desc(), Course.id)
    )
    return db.execute(stmt).all()
