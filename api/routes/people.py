"""Students and enrollments: owner or admin (SEC-01, table 5.1)."""

from fastapi import APIRouter, status
from sqlalchemy import select

import services
from auth import AdminUser, CurrentUser, SessionDep
from models import Course, Enrollment, Student
from problem import errors
from schemas import EnrollmentDetail, EnrollmentIn, EnrollmentOut, StudentIn, StudentOut

router = APIRouter(tags=["students and enrollments"])


def enrollment_details():
    # the query itself, not rows: callers add a where() before running it
    return (
        select(
            Enrollment.id,
            Enrollment.course_id,
            Course.title.label("course_title"),
            Enrollment.student_id,
            Student.name.label("student_name"),
            Enrollment.enrolled_at,
        )
        .join(Enrollment.course)
        .join(Enrollment.student)
        .order_by(Enrollment.id)
    )


@router.post(
    "/enrollments",
    response_model=EnrollmentOut,
    status_code=201,
    summary="Enroll a student in a course (the student themselves or admin)",
    responses=errors(
        "401",
        "403",
        "404 course-not-found student-not-found",
        "409 already-enrolled",
        "422",
    ),
)
def create_enrollment(data: EnrollmentIn, db: SessionDep, user: CurrentUser):
    # the owner check lives in the service: GraphQL enroll runs the same one
    return services.enroll(db, user, data.course_id, data.student_id)


@router.delete(
    "/enrollments/{enrollment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Cancel an enrollment (its student or admin)",
    responses=errors("401", "403", "404 enrollment-not-found", "422"),
)
def cancel_enrollment(enrollment_id: int, db: SessionDep, user: CurrentUser):
    services.cancel_enrollment(db, user, enrollment_id)


@router.get(
    "/enrollments",
    response_model=list[EnrollmentDetail],
    summary="All enrollments (admin)",
    responses=errors("401", "403"),
)
def list_enrollments(db: SessionDep, _: AdminUser):
    return db.execute(enrollment_details()).all()


@router.post(
    "/students",
    response_model=StudentOut,
    status_code=201,
    summary="Create a student profile without an account (admin)",
    responses=errors("401", "403", "409 email-taken", "422"),
)
def create_student(data: StudentIn, db: SessionDep, _: AdminUser):
    return services.create_student(db, data.name, data.email)


@router.get(
    "/students/{student_id}",
    response_model=StudentOut,
    summary="A student profile (the student themselves or admin)",
    responses=errors("401", "403", "404 student-not-found", "422"),
)
def get_student(student_id: int, db: SessionDep, user: CurrentUser):
    return services.get_student(db, user, student_id)


@router.get(
    "/students/{student_id}/enrollments",
    response_model=list[EnrollmentDetail],
    summary="A student's enrollments (the student themselves or admin)",
    responses=errors("401", "403", "404 student-not-found", "422"),
)
def list_student_enrollments(student_id: int, db: SessionDep, user: CurrentUser):
    services.get_student(db, user, student_id)
    stmt = enrollment_details().where(Enrollment.student_id == student_id)
    return db.execute(stmt).all()
