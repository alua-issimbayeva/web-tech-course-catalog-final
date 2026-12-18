"""Services layer: application rules without HTTP and without GraphQL (API-04).

REST routes and GraphQL resolvers call these functions instead of repeating the
checks. A function raises ServiceError for a business-rule refusal (404, 409,
429: REST turns it into Problem Details, GraphQL into userErrors) and AccessDenied
for a permission refusal (REST 403, GraphQL error).
"""

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from models import Course, Enrollment, Student, User
from security import password_hash

# Constraint name -> (code, message). Names come from naming_convention in db.py.
CONSTRAINT_ERRORS = {
    "students_email_key": ("email-taken", "This e-mail is already registered"),
    "users_email_key": ("email-taken", "This e-mail is already registered"),
    "enrollments_course_id_student_id_key": (
        "already-enrolled",
        "The student is already enrolled in this course",
    ),
    "enrollments_course_id_fkey": ("course-not-found", "Course not found"),
    "enrollments_student_id_fkey": ("student-not-found", "Student not found"),
}


class ServiceError(Exception):
    """Expected refusal with a code: the end of the Problem Details type."""

    def __init__(self, code: str, message: str, retry_after: int | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        # seconds, for rate-limited
        self.retry_after = retry_after


class AccessDenied(Exception):
    """The caller is known but may not do this (REST 403, a GraphQL error)."""

    def __init__(self, message: str = "Not allowed"):
        super().__init__(message)
        self.message = message


def commit(db: Session, overrides: dict | None = None) -> None:
    """Commit and translate a known constraint violation into a ServiceError.

    overrides: the same constraint can mean different things in different
    operations (enrollments_course_id_fkey on enroll vs on deleting a course).
    """
    try:
        db.commit()
    except IntegrityError as exc:
        # after a failed commit the session is in an aborted transaction
        db.rollback()
        name = exc.orig.diag.constraint_name
        known = (overrides or {}).get(name) or CONSTRAINT_ERRORS.get(name)
        if known is None:
            # an unfamiliar violation is a bug in the code: let it surface as a 500
            raise
        raise ServiceError(*known) from exc


# --- users and students ------------------------------------------------------


def normalize_email(email: str) -> str:
    """One spelling per address: A@x.kz and a@x.kz are the same (FR-03)."""
    return email.strip().lower()


def can_access_student(user: User, student_id: int) -> bool:
    """An administrator sees everyone, a student only themselves.

    The owner comes from the token (user.student_id), never from the request:
    the id in the request is a pointer, not proof (SEC-01).
    """
    return user.role == "admin" or user.student_id == student_id


def require_student_access(user: User, student_id: int) -> None:
    if not can_access_student(user, student_id):
        # 403 for every "owner, admin" row, also when the id does not exist,
        # so the answer does not reveal which ids exist (docs/ARCHITECTURE.md)
        raise AccessDenied("You can access only your own profile and enrollments")


def register(db: Session, email: str, name: str, password: str) -> User:
    """A student profile and a user with the student role, in one transaction."""
    email = normalize_email(email)
    student = Student(name=name.strip(), email=email)
    user = User(
        email=email,
        password_hash=password_hash.hash(password),
        role="student",
        student=student,
    )
    db.add(user)
    # one commit: if the e-mail is taken, neither row stays (no orphan profile)
    commit(db)
    return user


def create_student(db: Session, name: str, email: str) -> Student:
    student = Student(name=name.strip(), email=normalize_email(email))
    db.add(student)
    commit(db)
    return student


def get_student(db: Session, actor: User, student_id: int) -> Student:
    require_student_access(actor, student_id)
    student = db.get(Student, student_id)
    if student is None:
        raise ServiceError("student-not-found", "Student not found")
    return student


# --- courses -----------------------------------------------------------------


def get_course(db: Session, course_id: str) -> Course:
    course = db.get(Course, course_id)
    if course is None:
        raise ServiceError("course-not-found", "Course not found")
    return course


def like_course(db: Session, course_id: str) -> Course:
    # the database does the adding: UPDATE ... SET likes = likes + 1 RETURNING ...
    stmt = (
        update(Course)
        .where(Course.id == course_id)
        .values(likes=Course.likes + 1)
        .returning(Course)
    )
    course = db.scalars(stmt).one_or_none()
    if course is None:
        raise ServiceError("course-not-found", "Course not found")
    commit(db)
    return course


def enrolled_count(db: Session, course_id: str) -> int:
    stmt = select(func.count()).select_from(Enrollment).where(Enrollment.course_id == course_id)
    return db.scalar(stmt)


# --- enrollments -------------------------------------------------------------


def enroll(db: Session, actor: User, course_id: str, student_id: int | None) -> Enrollment:
    """Enroll a student; a student only themselves, an administrator anyone."""
    if student_id is None:
        # a student may leave studentId out: it is taken from the token
        student_id = actor.student_id
        if student_id is None:
            raise ServiceError("student-not-found", "Give studentId: this account has no profile")
    require_student_access(actor, student_id)
    enrollment = Enrollment(course_id=course_id, student_id=student_id)
    db.add(enrollment)
    commit(db)
    return enrollment


# --- the catalog -------------------------------------------------------------


def _course_query():
    """Courses with their enrolled count: one query with an aggregate (API-05)."""
    enrolled = (
        select(Enrollment.course_id, func.count().label("n"))
        .group_by(Enrollment.course_id)
        .subquery()
    )
    return select(Course, func.coalesce(enrolled.c.n, 0)).outerjoin(
        enrolled, enrolled.c.course_id == Course.id
    )


def _course_view(course: Course, enrolled: int) -> dict:
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "credits": course.credits,
        "is_elective": course.is_elective,
        "likes": course.likes,
        "level": course.level,
        "enrolled_count": enrolled,
    }


def list_courses(
    db: Session,
    *,
    is_elective: bool | None,
    level: str | None,
    q: str | None,
    sort: str,
    offset: int,
    limit: int,
) -> tuple[list[dict], int]:
    """One page of the catalog and the total number of matching courses."""
    filters = []
    # "is not None" so that ?is_elective=false still filters
    if is_elective is not None:
        filters.append(Course.is_elective == is_elective)
    if level is not None:
        filters.append(Course.level == level)
    if q:
        # a bound parameter, not text glued into SQL (SEC-04)
        filters.append(Course.title.icontains(q, autoescape=True))
    # sort comes from an allowlist (schemas.Sort), never straight into SQL
    order = (Course.title, Course.id) if sort == "title" else (Course.likes.desc(), Course.id)

    total = db.scalar(select(func.count()).select_from(Course).where(*filters))
    stmt = _course_query().where(*filters).order_by(*order).offset(offset).limit(limit)
    return [_course_view(c, n) for c, n in db.execute(stmt).all()], total


def course_detail(db: Session, course_id: str) -> dict:
    row = db.execute(_course_query().where(Course.id == course_id)).one_or_none()
    if row is None:
        raise ServiceError("course-not-found", "Course not found")
    return _course_view(*row)


# --- course management (admin, FR-07) ------------------------------------------

COURSE_CREATE_ERRORS = {"courses_pkey": ("course-id-taken", "A course with this id already exists")}
# the same constraint as on enroll, but here it means the course still has students
COURSE_DELETE_ERRORS = {
    "enrollments_course_id_fkey": (
        "course-has-enrollments",
        "The course has enrollments: cancel them before deleting the course",
    )
}


def create_course(db: Session, data: dict) -> Course:
    course = Course(**data)
    db.add(course)
    commit(db, COURSE_CREATE_ERRORS)
    return course


def update_course(db: Session, course_id: str, data: dict) -> Course:
    course = get_course(db, course_id)
    for name, value in data.items():
        setattr(course, name, value)
    commit(db)
    return course


def delete_course(db: Session, course_id: str) -> None:
    """Delete a course without enrollments; its lessons go with it (CASCADE)."""
    course = get_course(db, course_id)
    db.delete(course)
    commit(db, COURSE_DELETE_ERRORS)


# --- cancelling an enrollment (FR-06) -------------------------------------------


def cancel_enrollment(db: Session, actor: User, enrollment_id: int) -> Enrollment:
    """The owner or an administrator cancels; the learning progress stays (VID-05)."""
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise ServiceError("enrollment-not-found", "Enrollment not found")
    require_student_access(actor, enrollment.student_id)
    db.delete(enrollment)
    commit(db)
    return enrollment
