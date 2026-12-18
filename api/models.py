from datetime import datetime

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
