"""GraphQL on Strawberry: the same rules as REST (table 5.1, SEC-01, SEC-09).

Permissions sit on the fields of the types, so they fire on every path that
reaches a type. Business-rule refusals (404, 409) arrive in userErrors with the
same codes as REST; a permission refusal is a GraphQL error.
"""

from collections import defaultdict
from datetime import datetime
from typing import Annotated

import strawberry
from fastapi import Depends
from graphql import GraphQLError
from sqlalchemy import Integer, func, literal, select, union_all
from sqlalchemy.orm import Session
from strawberry.dataloader import DataLoader
from strawberry.extensions import (
    DisableIntrospection,
    MaskErrors,
    MaxAliasesLimiter,
    QueryDepthLimiter,
)
from strawberry.fastapi import BaseContext, GraphQLRouter
from strawberry.permission import BasePermission
from strawberry.types import Info

import services
from auth import get_optional_user
from config import settings
from db import get_db
from models import Course, Enrollment, Lesson, LessonPosition, LessonProgress, Student, User
from services import AccessDenied, can_access_student


def check_limit(limit: int) -> int:
    if not 1 <= limit <= 100:
        raise GraphQLError("limit must be between 1 and 100")
    return limit


def parse_id(value: strawberry.ID) -> int:
    try:
        return int(value)
    except ValueError:
        raise GraphQLError(f"Invalid ID: {value!r}") from None


def should_mask(error: GraphQLError) -> bool:
    """Hide unexpected exceptions; our GraphQLError and AccessDenied stay visible."""
    original = error.original_error
    return original is not None and not isinstance(original, GraphQLError | AccessDenied)


def batch_loader(db: Session, column, many: bool = False) -> DataLoader:
    """Gathers keys in one pass and loads all rows with a single IN (...) query."""
    model = column.class_

    async def load(keys: list) -> list:
        rows = db.scalars(select(model).where(column.in_(keys))).all()
        groups = defaultdict(list)
        # match rows to keys by value, not by position
        for row in rows:
            groups[getattr(row, column.key)].append(row)
        if many:
            return [groups[key] for key in keys]
        return [groups[key][0] if groups[key] else None for key in keys]

    return DataLoader(load_fn=load)


def enrolled_count_loader(db: Session) -> DataLoader:
    async def load(course_ids: list[str]) -> list[int]:
        stmt = (
            select(Enrollment.course_id, func.count())
            .where(Enrollment.course_id.in_(course_ids))
            .group_by(Enrollment.course_id)
        )
        counts = dict(db.execute(stmt).all())
        return [counts.get(course_id, 0) for course_id in course_ids]

    return DataLoader(load_fn=load)


def video_lessons_loader(db: Session) -> DataLoader:
    """Lessons with a video of many courses in one query, in order (VID-01)."""

    async def load(course_ids: list[str]) -> list[list[Lesson]]:
        stmt = (
            select(Lesson)
            .where(Lesson.course_id.in_(course_ids), Lesson.video_key.is_not(None))
            .order_by(Lesson.position, Lesson.id)
        )
        groups = defaultdict(list)
        for lesson in db.scalars(stmt):
            groups[lesson.course_id].append(lesson)
        return [groups[course_id] for course_id in course_ids]

    return DataLoader(load_fn=load)


def learning_loader(db: Session) -> DataLoader:
    """Completed lessons and saved places of many students in one query (API-05).

    One UNION ALL instead of two queries keeps "My courses" at 6 queries for any
    number of enrollments.
    """

    async def load(student_ids: list[int]) -> list[tuple[set[int], dict]]:
        completed = select(
            LessonProgress.student_id,
            LessonProgress.lesson_id,
            literal(None, Integer).label("seconds"),
            LessonProgress.completed_at.label("at"),
        ).where(LessonProgress.student_id.in_(student_ids))
        places = select(
            LessonPosition.student_id,
            LessonPosition.lesson_id,
            LessonPosition.position_seconds,
            LessonPosition.updated_at,
        ).where(LessonPosition.student_id.in_(student_ids))
        done = defaultdict(set)
        positions = defaultdict(dict)
        for student_id, lesson_id, seconds, at in db.execute(union_all(completed, places)):
            if seconds is None:
                done[student_id].add(lesson_id)
            else:
                positions[student_id][lesson_id] = (seconds, at)
        return [(done[student_id], positions[student_id]) for student_id in student_ids]

    return DataLoader(load_fn=load)


class Context(BaseContext):
    """Per request: the session, the user, and the loaders live for one request."""

    def __init__(self, db: Session, user: User | None):
        super().__init__()
        self.db = db
        self.user = user  # None if the request came without a token
        self.course = batch_loader(db, Course.id)
        self.student = batch_loader(db, Student.id)
        self.enrollments_of_course = batch_loader(db, Enrollment.course_id, many=True)
        self.enrollments_of_student = batch_loader(db, Enrollment.student_id, many=True)
        self.enrolled_count = enrolled_count_loader(db)
        self.video_lessons = video_lessons_loader(db)
        self.learning = learning_loader(db)


def get_context(
    db: Annotated[Session, Depends(get_db)],
    # a bad token -> 401 from FastAPI before GraphQL starts; no token -> None
    user: Annotated[User | None, Depends(get_optional_user)],
) -> Context:
    return Context(db, user)


def require_user(info: Info) -> User:
    user = info.context.user
    if user is None:
        raise GraphQLError("Authentication required")
    return user


class IsAuthenticated(BasePermission):
    message = "Authentication required"

    def has_permission(self, source, info: Info, **kwargs) -> bool:
        return info.context.user is not None


class IsAdmin(BasePermission):
    message = "Admin role required"

    def has_permission(self, source, info: Info, **kwargs) -> bool:
        user = info.context.user
        return user is not None and user.role == "admin"


class IsSelfOrAdmin(BasePermission):
    """For Student fields: source is the student row itself."""

    message = "Not allowed to read this field"

    def has_permission(self, source, info: Info, **kwargs) -> bool:
        user = info.context.user
        # a student's id is a GraphQL string, user.student_id is a number
        return user is not None and can_access_student(user, int(source.id))


class IsEnrollmentOwnerOrAdmin(BasePermission):
    """For Enrollment fields: source is the enrollment row."""

    message = "Not allowed to read this field"

    def has_permission(self, source, info: Info, **kwargs) -> bool:
        user = info.context.user
        return user is not None and can_access_student(user, source.student_id)


@strawberry.type(name="Lesson", description="The public fields of a lesson with a video")
class LessonType:
    id: strawberry.ID
    position: int
    title: str
    duration_seconds: int
    is_preview: bool


@strawberry.type(name="Progress")
class ProgressType:
    completed_lesson_ids: list[strawberry.ID]
    completed_lessons: int
    total_lessons: int
    percent: int
    next_lesson_id: strawberry.ID | None
    resume_lesson_id: strawberry.ID | None = strawberry.field(
        description="Where to continue: the lesson watched last, else the next one"
    )
    resume_seconds: int = strawberry.field(
        description="The saved second in resumeLessonId; 0 for anyone but the owner"
    )


@strawberry.type(name="Course")
class CourseType:
    id: strawberry.ID
    title: str
    description: str
    credits: int
    is_elective: bool
    likes: int
    level: str

    @strawberry.field(description="The number of enrolled students, open to all")
    async def enrolled_count(self, info: Info) -> int:
        return await info.context.enrolled_count.load(self.id)

    @strawberry.field(description="Lessons with a video, in order; drafts do not exist here")
    async def lessons(self, info: Info) -> list[LessonType]:
        lessons = await info.context.video_lessons.load(self.id)
        return [
            LessonType(
                id=lesson.id,
                position=lesson.position,
                title=lesson.title,
                duration_seconds=lesson.duration_seconds,
                is_preview=lesson.is_preview,
            )
            for lesson in lessons
        ]

    @strawberry.field
    async def lessons_count(self, info: Info) -> int:
        return len(await info.context.video_lessons.load(self.id))

    @strawberry.field(description="The sum of the durations of the lessons with a video")
    async def duration_seconds(self, info: Info) -> int:
        lessons = await info.context.video_lessons.load(self.id)
        return sum(lesson.duration_seconds for lesson in lessons)

    @strawberry.field(
        permission_classes=[IsAdmin],
        description="Who is enrolled: personal data, admin only",
    )
    async def enrollments(self, info: Info) -> list["EnrollmentType"]:
        return await info.context.enrollments_of_course.load(self.id)


@strawberry.type(name="Student")
class StudentType:
    id: strawberry.ID
    name: str
    # nullable on purpose: a denied field becomes null without nulling the parent;
    # the check sits on the type's field, so it fires on every path to Student
    email: str | None = strawberry.field(permission_classes=[IsSelfOrAdmin])

    @strawberry.field(permission_classes=[IsSelfOrAdmin])
    async def enrollments(self, info: Info) -> list["EnrollmentType"] | None:
        return await info.context.enrollments_of_student.load(int(self.id))


@strawberry.type(name="Enrollment")
class EnrollmentType:
    id: strawberry.ID
    enrolled_at: datetime
    course_id: strawberry.Private[str]
    student_id: strawberry.Private[int]

    @strawberry.field
    async def course(self, info: Info) -> CourseType:
        return await info.context.course.load(self.course_id)

    @strawberry.field
    async def student(self, info: Info) -> StudentType:
        return await info.context.student.load(self.student_id)

    @strawberry.field(
        permission_classes=[IsEnrollmentOwnerOrAdmin],
        description="Completed lessons, total, percentage and the next lesson",
    )
    async def progress(self, info: Info) -> ProgressType | None:
        # two loaders, each one query for all enrollments of the request (API-05)
        lessons = await info.context.video_lessons.load(self.course_id)
        done, places = await info.context.learning.load(self.student_id)
        # the saved place goes only to its owner; the administrator sees the next lesson
        user = info.context.user
        is_owner = user is not None and user.student_id == self.student_id
        positions = places if is_owner else None
        view = services.progress_view([lesson.id for lesson in lessons], done, positions)
        return ProgressType(
            completed_lesson_ids=view["completed_lesson_ids"],
            completed_lessons=view["completed_lessons"],
            total_lessons=view["total_lessons"],
            percent=view["percent"],
            next_lesson_id=view["next_lesson_id"],
            resume_lesson_id=view["resume_lesson_id"],
            resume_seconds=view["resume_seconds"],
        )


@strawberry.type(name="User")
class UserType:
    # a whitelist, like UserOut: password_hash is not here
    id: strawberry.ID
    email: str
    role: str
    student_id: strawberry.Private[int | None]

    @strawberry.field(description="The student profile; null for an administrator")
    async def student(self, info: Info) -> StudentType | None:
        if self.student_id is None:
            return None
        return await info.context.student.load(self.student_id)


@strawberry.type
class Query:
    @strawberry.field
    def courses(
        self,
        info: Info,
        is_elective: bool | None = None,
        level: str | None = None,
        limit: int = 20,
    ) -> list[CourseType]:
        stmt = select(Course).order_by(Course.likes.desc(), Course.id).limit(check_limit(limit))
        if is_elective is not None:
            stmt = stmt.where(Course.is_elective == is_elective)
        if level is not None:
            stmt = stmt.where(Course.level == level)
        return info.context.db.scalars(stmt).all()

    @strawberry.field
    def course(self, info: Info, id: strawberry.ID) -> CourseType | None:
        return info.context.db.get(Course, id)

    @strawberry.field(permission_classes=[IsAuthenticated])
    def me(self, info: Info) -> UserType:
        return info.context.user

    @strawberry.field(permission_classes=[IsAdmin])
    def students(self, info: Info, limit: int = 20) -> list[StudentType]:
        stmt = select(Student).order_by(Student.id).limit(check_limit(limit))
        return info.context.db.scalars(stmt).all()

    @strawberry.field(permission_classes=[IsAuthenticated])
    def student(self, info: Info, id: strawberry.ID) -> StudentType | None:
        student_id = parse_id(id)
        # someone else's profile is an access error, not an empty answer
        services.require_student_access(info.context.user, student_id)
        return info.context.db.get(Student, student_id)

    @strawberry.field(permission_classes=[IsAdmin])
    def enrollments(self, info: Info, limit: int = 20) -> list[EnrollmentType]:
        stmt = select(Enrollment).order_by(Enrollment.id).limit(check_limit(limit))
        return info.context.db.scalars(stmt).all()


@strawberry.type
class UserError:
    code: str
    message: str


@strawberry.input
class EnrollInput:
    course_id: strawberry.ID
    # optional for a student: their own profile is taken from the token
    student_id: strawberry.ID | None = None


@strawberry.type
class EnrollPayload:
    enrollment: EnrollmentType | None = None
    user_errors: list[UserError] = strawberry.field(default_factory=list)


@strawberry.type
class LikePayload:
    course: CourseType | None = None
    user_errors: list[UserError] = strawberry.field(default_factory=list)


def as_user_errors(err: services.ServiceError) -> list[UserError]:
    return [UserError(code=err.code, message=err.message)]


@strawberry.type
class Mutation:
    @strawberry.mutation(permission_classes=[IsAuthenticated])
    def enroll(self, info: Info, input: EnrollInput) -> EnrollPayload:
        student_id = parse_id(input.student_id) if input.student_id is not None else None
        try:
            # the same function and the same owner check as REST POST /enrollments
            enrollment = services.enroll(
                info.context.db, info.context.user, input.course_id, student_id
            )
        except services.ServiceError as err:
            return EnrollPayload(user_errors=as_user_errors(err))
        return EnrollPayload(enrollment=enrollment)

    @strawberry.mutation(permission_classes=[IsAuthenticated])
    def like_course(self, info: Info, id: strawberry.ID) -> LikePayload:
        try:
            course = services.like_course(info.context.db, id)
        except services.ServiceError as err:
            return LikePayload(user_errors=as_user_errors(err))
        return LikePayload(course=course)


extensions = [
    QueryDepthLimiter(max_depth=5),
    MaxAliasesLimiter(max_alias_count=10),
    MaskErrors(should_mask_error=should_mask),
]
if not settings.introspection_enabled:
    extensions.append(DisableIntrospection())

schema = strawberry.Schema(query=Query, mutation=Mutation, extensions=extensions)
# GraphiQL only where introspection is allowed (not in production)
graphql_app = GraphQLRouter(
    schema,
    context_getter=get_context,
    graphql_ide="graphiql" if settings.introspection_enabled else None,
)
