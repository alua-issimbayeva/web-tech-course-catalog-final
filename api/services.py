"""Services layer: application rules without HTTP and without GraphQL (API-04).

REST routes and GraphQL resolvers call these functions instead of repeating the
checks. A function raises ServiceError for a business-rule refusal (404, 409,
429: REST turns it into Problem Details, GraphQL into userErrors) and AccessDenied
for a permission refusal (REST 403, GraphQL error).
"""

from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import assistant
import realtime
import videos
from errors import AccessDenied, ServiceError
from models import Course, Enrollment, Lesson, LessonPosition, LessonProgress, Student, User
from security import password_hash

__all__ = ["AccessDenied", "ServiceError"]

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
    likes = course.likes
    commit(db)
    # RT-01: only after a successful commit, and only ids and counters
    realtime.publish("course.liked", courseId=course_id, likes=likes)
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
    realtime.publish(
        "enrollment.created", courseId=course_id, enrolled=enrolled_count(db, course_id)
    )
    return enrollment


# --- the catalog -------------------------------------------------------------


def _course_query():
    """Courses with enrolled count, lesson count and duration: one query (API-05).

    Lessons are counted by an aggregate, not by a query per course, and only
    lessons with a video count: a draft does not exist for students (VID-02).
    """
    enrolled = (
        select(Enrollment.course_id, func.count().label("n"))
        .group_by(Enrollment.course_id)
        .subquery()
    )
    lessons = (
        select(
            Lesson.course_id,
            func.count().label("n"),
            func.sum(Lesson.duration_seconds).label("seconds"),
        )
        .where(Lesson.video_key.is_not(None))
        .group_by(Lesson.course_id)
        .subquery()
    )
    return (
        select(
            Course,
            func.coalesce(enrolled.c.n, 0),
            func.coalesce(lessons.c.n, 0),
            func.coalesce(lessons.c.seconds, 0),
        )
        .outerjoin(enrolled, enrolled.c.course_id == Course.id)
        .outerjoin(lessons, lessons.c.course_id == Course.id)
    )


def _course_view(course: Course, enrolled: int, lessons: int, seconds: int) -> dict:
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "credits": course.credits,
        "is_elective": course.is_elective,
        "likes": course.likes,
        "level": course.level,
        "enrolled_count": enrolled,
        "lessons_count": lessons,
        "duration_seconds": seconds,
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
    return [_course_view(*row) for row in db.execute(stmt).all()], total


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
    assistant.refresh_quietly(db, course.id)  # the course is saved even if this fails (AI-05)
    return course


def update_course(db: Session, course_id: str, data: dict) -> Course:
    course = get_course(db, course_id)
    for name, value in data.items():
        setattr(course, name, value)
    commit(db)
    assistant.refresh_quietly(db, course_id)
    realtime.publish("course.updated", courseId=course_id)
    return course


def delete_course(db: Session, course_id: str) -> None:
    """Delete a course without enrollments, with its lessons and their files.

    The lessons go by ON DELETE CASCADE; the files are deleted only after the
    commit, so a refused delete (409) keeps them.
    """
    course = get_course(db, course_id)
    keys = db.scalars(
        select(Lesson.video_key).where(Lesson.course_id == course_id, Lesson.video_key.is_not(None))
    ).all()
    db.delete(course)
    commit(db, COURSE_DELETE_ERRORS)
    realtime.publish("course.deleted", courseId=course_id)
    for key in keys:
        videos.delete_file(key)


# --- cancelling an enrollment (FR-06) -------------------------------------------


def cancel_enrollment(db: Session, actor: User, enrollment_id: int) -> Enrollment:
    """The owner or an administrator cancels; the learning progress stays (VID-05)."""
    enrollment = db.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise ServiceError("enrollment-not-found", "Enrollment not found")
    require_student_access(actor, enrollment.student_id)
    course_id = enrollment.course_id
    db.delete(enrollment)
    commit(db)
    realtime.publish(
        "enrollment.deleted", courseId=course_id, enrolled=enrolled_count(db, course_id)
    )
    return enrollment


# --- lessons (VID-02) ----------------------------------------------------------


def is_enrolled(db: Session, student_id: int | None, course_id: str) -> bool:
    if student_id is None:
        return False
    stmt = select(Enrollment.id).where(
        Enrollment.student_id == student_id, Enrollment.course_id == course_id
    )
    return db.scalar(stmt) is not None


def get_lesson(db: Session, actor: User | None, lesson_id: int) -> Lesson:
    """A lesson that exists for this caller: a draft exists only for admin."""
    lesson = db.get(Lesson, lesson_id)
    is_admin = actor is not None and actor.role == "admin"
    if lesson is None or (not lesson.has_video and not is_admin):
        raise ServiceError("lesson-not-found", "Lesson not found")
    return lesson


def require_lesson_access(db: Session, actor: User, lesson: Lesson) -> None:
    """Details and video: admin, an enrolled student, anyone signed in for a preview."""
    if actor.role == "admin" or lesson.is_preview:
        return
    if not is_enrolled(db, actor.student_id, lesson.course_id):
        raise AccessDenied("Enroll in the course to watch this lesson")


def list_lessons(db: Session, course_id: str, include_drafts: bool) -> list[Lesson]:
    get_course(db, course_id)
    stmt = select(Lesson).where(Lesson.course_id == course_id)
    if not include_drafts:
        stmt = stmt.where(Lesson.video_key.is_not(None))
    # in position order, and on a tie by id (VID-01)
    return list(db.scalars(stmt.order_by(Lesson.position, Lesson.id)))


def create_lesson(db: Session, course_id: str, data: dict) -> Lesson:
    """A new lesson is a draft until its video is uploaded."""
    get_course(db, course_id)
    if data.get("position") is None:
        # without a position the lesson goes last
        last = db.scalar(select(func.max(Lesson.position)).where(Lesson.course_id == course_id))
        data["position"] = (last or 0) + 1
    lesson = Lesson(course_id=course_id, **data)
    db.add(lesson)
    commit(db)
    return lesson


def update_lesson(db: Session, actor: User, lesson_id: int, data: dict) -> Lesson:
    lesson = get_lesson(db, actor, lesson_id)
    for name, value in data.items():
        setattr(lesson, name, value)
    commit(db)
    return lesson


def delete_lesson(db: Session, actor: User, lesson_id: int) -> Lesson:
    """The lesson, its progress marks (CASCADE) and then its file."""
    lesson = get_lesson(db, actor, lesson_id)
    key = lesson.video_key
    db.delete(lesson)
    commit(db)
    videos.delete_file(key)
    return lesson


def attach_video(db: Session, lesson: Lesson, stored: "videos.StoredVideo") -> Lesson:
    """Point the lesson at a new file; the old file goes only after the commit.

    If the database write fails, the new file is deleted: no orphan files.
    """
    old_key = lesson.video_key
    lesson.video_key, lesson.video_type, lesson.video_size = stored.key, stored.type, stored.size
    try:
        commit(db)
    except Exception:
        db.rollback()
        videos.delete_file(stored.key)
        raise
    if old_key != stored.key:
        videos.delete_file(old_key)
    return lesson


# --- progress (VID-05) ---------------------------------------------------------


def set_progress(db: Session, actor: User, lesson_id: int, completed: bool) -> Lesson:
    """Only an enrolled student marks lessons; admin and others get 403."""
    lesson = get_lesson(db, actor, lesson_id)
    if actor.student_id is None or not is_enrolled(db, actor.student_id, lesson.course_id):
        raise AccessDenied("Only a student enrolled in the course can mark its lessons")
    if completed:
        # a repeated mark is not a duplicate and not a 500
        stmt = (
            pg_insert(LessonProgress)
            .values(student_id=actor.student_id, lesson_id=lesson.id)
            .on_conflict_do_nothing()
        )
        db.execute(stmt)
    else:
        db.execute(
            delete(LessonProgress).where(
                LessonProgress.student_id == actor.student_id,
                LessonProgress.lesson_id == lesson.id,
            )
        )
    commit(db)
    return lesson


# lesson id -> (the saved second, when it was saved)
Positions = dict[int, tuple[int, datetime]]


def progress_view(
    lesson_ids: list[int], done: set[int], positions: Positions | None = None
) -> dict:
    """completedLessonIds, completedLessons, totalLessons, percent, nextLessonId,
    and where to resume: resumeLessonId and resumeSeconds."""
    completed = [lesson_id for lesson_id in lesson_ids if lesson_id in done]
    total = len(lesson_ids)
    next_lesson_id = next((i for i in lesson_ids if i not in done), None)
    # the lesson watched last, unless it has been completed since: then the next one
    watched = [
        (positions[i][1], i) for i in lesson_ids if positions and i in positions and i not in done
    ]
    if watched:
        resume_lesson_id = max(watched)[1]
        resume_seconds = positions[resume_lesson_id][0]
    else:
        resume_lesson_id, resume_seconds = next_lesson_id, 0
    return {
        "completed_lesson_ids": completed,
        "completed_lessons": len(completed),
        "total_lessons": total,
        # an integer; 100 only when every lesson is completed
        "percent": len(completed) * 100 // total if total else 0,
        "next_lesson_id": next_lesson_id,
        "resume_lesson_id": resume_lesson_id,
        "resume_seconds": resume_seconds,
    }


def positions_of(db: Session, student_id: int, lesson_ids: list[int]) -> Positions:
    stmt = select(
        LessonPosition.lesson_id, LessonPosition.position_seconds, LessonPosition.updated_at
    ).where(LessonPosition.student_id == student_id, LessonPosition.lesson_id.in_(lesson_ids))
    return {lesson_id: (seconds, at) for lesson_id, seconds, at in db.execute(stmt)}


def can_save_position(db: Session, actor: User, lesson: Lesson) -> bool:
    """The same rule as completion marks: only a student enrolled in the course."""
    return actor.student_id is not None and is_enrolled(db, actor.student_id, lesson.course_id)


def save_position(db: Session, actor: User, lesson_id: int, seconds: int) -> None:
    """Resume where you left off: store the second the player reached."""
    lesson = get_lesson(db, actor, lesson_id)
    if not can_save_position(db, actor, lesson):
        raise AccessDenied("Only a student enrolled in the course can save their place")
    # from 0 to the lesson's duration; the player may report a little past the
    # duration the administrator entered, so the end is clamped, not refused
    seconds = min(seconds, lesson.duration_seconds)
    stmt = pg_insert(LessonPosition).values(
        student_id=actor.student_id, lesson_id=lesson.id, position_seconds=seconds
    )
    db.execute(
        stmt.on_conflict_do_update(
            index_elements=[LessonPosition.student_id, LessonPosition.lesson_id],
            set_={"position_seconds": seconds, "updated_at": func.now()},
        )
    )
    commit(db)


def my_position(db: Session, actor: User, lesson: Lesson) -> int | None:
    """The caller's own saved second in a lesson; nobody else's is ever returned."""
    if actor.student_id is None:
        return None
    return db.scalar(
        select(LessonPosition.position_seconds).where(
            LessonPosition.student_id == actor.student_id, LessonPosition.lesson_id == lesson.id
        )
    )


def course_progress(db: Session, actor: User, course_id: str) -> dict:
    get_course(db, course_id)
    if not is_enrolled(db, actor.student_id, course_id):
        # not enrolled (or admin): zeros
        return progress_view([], set())
    lesson_ids = list(
        db.scalars(
            select(Lesson.id)
            .where(Lesson.course_id == course_id, Lesson.video_key.is_not(None))
            .order_by(Lesson.position, Lesson.id)
        )
    )
    done = set(
        db.scalars(
            select(LessonProgress.lesson_id).where(
                LessonProgress.student_id == actor.student_id,
                LessonProgress.lesson_id.in_(lesson_ids),
            )
        )
    )
    return progress_view(lesson_ids, done, positions_of(db, actor.student_id, lesson_ids))
