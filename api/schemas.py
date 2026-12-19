from datetime import datetime
from typing import Annotated, Literal

from email_validator import EmailNotValidError, validate_email
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel

Level = Literal["beginner", "intermediate", "advanced"]
Sort = Literal["popular", "title"]


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,  # is_elective <-> isElective in JSON
        validate_by_name=True,
        validate_by_alias=True,  # request bodies arrive with camelCase keys
        from_attributes=True,  # read SQLAlchemy objects and result rows
    )


class InputModel(CamelModel):
    # an unknown field is an error, not silently ignored: likes cannot be sent (FR-07)
    model_config = ConfigDict(extra="forbid")


def _check_email(value: str) -> str:
    # syntax only, no DNS lookup; test_environment allows the reserved .test
    # domain that check_all.py uses for its users (QA-02)
    try:
        result = validate_email(value, check_deliverability=False, test_environment=True)
    except EmailNotValidError as exc:
        raise ValueError(str(exc)) from None
    # one spelling per address (FR-03)
    return result.normalized.lower()


Email = Annotated[str, StringConstraints(max_length=254), AfterValidator(_check_email)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
# SEC-02: length only, no composition rules (NIST SP 800-63B-4)
Password = Annotated[str, Field(min_length=15, max_length=128)]


# --- courses -----------------------------------------------------------------


class CourseOut(CamelModel):
    id: str
    title: str
    description: str
    credits: int
    is_elective: bool
    likes: int
    level: str
    enrolled_count: int = 0
    # only lessons with a video count (VID-02, VID-07)
    lessons_count: int = 0
    duration_seconds: int = 0


Slug = Annotated[
    str, StringConstraints(max_length=64, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
]
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class CourseUpdate(InputModel):
    """PUT /courses/{id}: every field but the id, which never changes (FR-07).

    likes is not here, and extra="forbid" turns it (or an id) into a 422.
    """

    title: Title
    description: Description = ""
    credits: Annotated[int, Field(gt=0, le=60)]
    is_elective: bool = False
    level: Level


class CourseIn(CourseUpdate):
    id: Slug


class CourseStats(CamelModel):
    course_id: str
    enrolled: int


# --- students and enrollments -------------------------------------------------


class StudentIn(InputModel):
    name: Name
    email: Email


class StudentOut(CamelModel):
    id: int
    name: str
    email: str


class EnrollmentIn(InputModel):
    course_id: str
    # a student may leave it out: their own profile is taken from the token
    student_id: int | None = None


class EnrollmentOut(CamelModel):
    id: int
    course_id: str
    student_id: int
    enrolled_at: datetime


class EnrollmentDetail(EnrollmentOut):
    course_title: str
    student_name: str


# --- sign-in -----------------------------------------------------------------


class RegisterIn(InputModel):
    email: Email
    name: Name
    password: Password


class Token(BaseModel):
    """The field names are set by RFC 6749 (snake_case), an exception to camelCase."""

    access_token: str
    token_type: str = "bearer"
    expires_in: int


class UserOut(CamelModel):
    # a whitelist: password_hash is deliberately absent
    id: int
    email: str
    role: str
    student_id: int | None
    name: str | None = None


# --- lessons and progress (VID-02, VID-05) ---------------------------------------

Duration = Annotated[int, Field(ge=1, le=21600)]


class LessonIn(InputModel):
    """POST /courses/{id}/lessons and PUT /lessons/{id}; without position the
    new lesson goes last (and an edited one keeps its place)."""

    title: Title
    description: Description = ""
    duration_seconds: Duration
    position: Annotated[int, Field(ge=1, le=10000)] | None = None
    is_preview: bool = False


class LessonPublicOut(CamelModel):
    """What a guest and a student see in the lesson list (table 5.1)."""

    id: int
    position: int
    title: str
    duration_seconds: int
    is_preview: bool


class LessonAdminOut(LessonPublicOut):
    """admin also sees drafts and the file details; never the key or a path."""

    description: str
    has_video: bool
    video_type: str | None
    video_size: int | None


class LessonDetailOut(LessonPublicOut):
    course_id: str
    description: str
    has_video: bool
    # resume where you left off: the caller's own place, never anyone else's
    position_seconds: int | None = None
    # whether the player should report the place (an enrolled student)
    tracks_position: bool = False


class ProgressIn(InputModel):
    completed: bool


class CourseProgressOut(CamelModel):
    completed_lesson_ids: list[int]
    completed_lessons: int
    total_lessons: int
    percent: int
    next_lesson_id: int | None
    # the lesson and second to continue from: the last one watched, else the next
    resume_lesson_id: int | None
    resume_seconds: int


class PositionIn(InputModel):
    position_seconds: Annotated[int, Field(ge=0, le=21600)]


class SimilarCourseOut(CamelModel):
    course_id: str
    title: str
    level: Level
    score: float


# --- real time (RT-02) -----------------------------------------------------------


class WsTicket(CamelModel):
    """A one-time ticket for GET /ws?ticket=...; it works once and for 30 seconds."""

    ticket: str
    expires_in: int


# --- AI (AI-02, AI-06, AI-07) ---------------------------------------------------------

AiMode = Literal["mock", "live"]
AiText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]


class RecommendIn(InputModel):
    interests: AiText


class RecommendationOut(CamelModel):
    course_id: str
    reason: str = Field(max_length=300)


class RecommendOut(CamelModel):
    recommendations: list[RecommendationOut] = Field(min_length=1, max_length=5)
    mode: AiMode
    model: str


class AskIn(InputModel):
    question: AiText


class SourceOut(CamelModel):
    course_id: str
    title: str
    score: float


class AskOut(CamelModel):
    answer: str
    sources: list[SourceOut]
    mode: AiMode
    model: str
