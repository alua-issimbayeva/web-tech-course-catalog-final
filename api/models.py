from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Identity,
    Index,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.schema import conv

from config import settings
from db import Base


class Course(Base):
    __tablename__ = "courses"
    __table_args__ = (
        CheckConstraint("credits > 0", name="credits"),
        CheckConstraint("likes >= 0", name="likes"),
        # FR-07: the same rules as the Pydantic schema, enforced by the database too
        CheckConstraint(
            "id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 64", name="id_slug"
        ),
        CheckConstraint("length(title) BETWEEN 3 AND 120", name="title_length"),
        CheckConstraint("length(description) <= 2000", name="description_length"),
        CheckConstraint("level IN ('beginner', 'intermediate', 'advanced')", name="level"),
        # API-06: the catalog filters by level and is_elective and sorts by likes or title
        Index(None, "level"),
        Index(None, "is_elective"),
        Index(None, "likes"),
        Index(None, "title"),
    )

    id: Mapped[str] = mapped_column(primary_key=True)
    title: Mapped[str]
    description: Mapped[str]
    credits: Mapped[int]
    is_elective: Mapped[bool] = mapped_column(server_default=text("false"))
    likes: Mapped[int] = mapped_column(server_default=text("0"))
    level: Mapped[str]

    enrollments: Mapped[list["Enrollment"]] = relationship(
        back_populates="course", passive_deletes=True
    )


class Student(Base):
    __tablename__ = "students"
    __table_args__ = (
        CheckConstraint("length(name) >= 2", name="name"),
        # Lab 6 bonus 5: this constraint was named by hand in schema.sql and does
        # not follow the "_check" pattern, so conv() keeps the name as it is.
        CheckConstraint("position('@' IN email) > 1", name=conv("students_email_format")),
        # FR-03: A@x.kz and a@x.kz are one address; the database refuses upper case
        CheckConstraint("email = lower(email)", name="email_lower"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)

    enrollments: Mapped[list["Enrollment"]] = relationship(
        back_populates="student", passive_deletes=True
    )


class Enrollment(Base):
    __tablename__ = "enrollments"
    __table_args__ = (UniqueConstraint("course_id", "student_id"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    course_id: Mapped[str] = mapped_column(ForeignKey("courses.id", ondelete="RESTRICT"))
    student_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("students.id", ondelete="CASCADE"), index=True
    )
    enrolled_at: Mapped[datetime] = mapped_column(server_default=func.now())

    course: Mapped["Course"] = relationship(back_populates="enrollments")
    student: Mapped["Student"] = relationship(back_populates="enrollments")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('student', 'admin')", name="role"),
        CheckConstraint("email = lower(email)", name="email_lower"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    email: Mapped[str] = mapped_column(unique=True)
    # only the Argon2id hash is stored, never the password itself
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(server_default=text("'student'"))
    # one student - one account; NULL for the administrator; if the student
    # profile is deleted, the account stays
    student_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("students.id", ondelete="SET NULL"), unique=True
    )

    student: Mapped["Student | None"] = relationship()


class RateEvent(Base):
    """One counted attempt: a failed sign-in or an AI request (SEC-03, AI-04).

    The counter lives in PostgreSQL, not in process memory: it survives a restart
    and would be shared by several API instances.
    """

    __tablename__ = "rate_events"
    __table_args__ = (Index(None, "key", "created_at"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    # "login:<e-mail>" or "ai:<user id>"
    key: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())


class Lesson(Base):
    """A video lesson (VID-01). Without a video it is a draft that only admin sees."""

    __tablename__ = "lessons"
    __table_args__ = (
        CheckConstraint("position >= 1", name="position"),
        CheckConstraint("length(title) BETWEEN 3 AND 120", name="title_length"),
        CheckConstraint("length(description) <= 2000", name="description_length"),
        CheckConstraint("duration_seconds BETWEEN 1 AND 21600", name="duration"),
        CheckConstraint("video_type IN ('mp4', 'webm')", name="video_type"),
        CheckConstraint("video_size > 0", name="video_size"),
        # the three video fields are either all empty or all filled
        CheckConstraint(
            "(video_key IS NULL AND video_type IS NULL AND video_size IS NULL)"
            " OR (video_key IS NOT NULL AND video_type IS NOT NULL AND video_size IS NOT NULL)",
            name="video_all_or_none",
        ),
        # lessons of a course in order; also serves the foreign key on course_id
        Index(None, "course_id", "position", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    course_id: Mapped[str] = mapped_column(ForeignKey("courses.id", ondelete="CASCADE"))
    position: Mapped[int]
    title: Mapped[str]
    description: Mapped[str] = mapped_column(server_default=text("''"))
    duration_seconds: Mapped[int]
    is_preview: Mapped[bool] = mapped_column(server_default=text("false"))
    # the file name in VIDEO_DIR: <random UUID>.mp4 or .webm, never the client's name
    video_key: Mapped[str | None] = mapped_column(unique=True)
    video_type: Mapped[str | None]
    video_size: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())

    @property
    def has_video(self) -> bool:
        return self.video_key is not None


class LessonProgress(Base):
    """A completed lesson. Cancelling an enrollment keeps it (VID-05)."""

    __tablename__ = "lesson_progress"

    student_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("students.id", ondelete="CASCADE"), primary_key=True
    )
    lesson_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("lessons.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    completed_at: Mapped[datetime] = mapped_column(server_default=func.now())


class CourseEmbedding(Base):
    """AI-05: a course's meaning as a vector, for search, answers and recommendations.

    One row per course, replaced when the text or the model changes: content_hash
    is the SHA-256 of what was embedded, so reindex.py can find outdated rows.
    """

    __tablename__ = "course_embeddings"
    __table_args__ = (
        CheckConstraint("model <> ''", name="model_not_empty"),
        CheckConstraint("content_hash ~ '^[0-9a-f]{64}$'", name="content_hash_sha256"),
    )

    course_id: Mapped[str] = mapped_column(
        ForeignKey("courses.id", ondelete="CASCADE"), primary_key=True
    )
    model: Mapped[str]
    content_hash: Mapped[str]
    # the same dimension in mock and live (EMBEDDING_DIMENSIONS)
    embedding: Mapped[list[float]] = mapped_column(Vector(settings.embedding_dimensions))
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class LessonPosition(Base):
    """Resume where you left off: the second a student stopped at in a lesson.

    One row per "student and lesson" pair, overwritten as the player reports. It
    is kept apart from lesson_progress, where a row means "completed".
    """

    __tablename__ = "lesson_positions"
    __table_args__ = (
        # the upper bound is the lesson's duration: services.py clamps to it
        CheckConstraint("position_seconds BETWEEN 0 AND 21600", name="position_seconds"),
    )

    student_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("students.id", ondelete="CASCADE"), primary_key=True
    )
    lesson_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("lessons.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    position_seconds: Mapped[int]
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())
