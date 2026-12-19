"""Lessons, their videos and the learning progress (VID-02 - VID-05, SEC-14)."""

import logging

from fastapi import APIRouter, Request, status
from fastapi.responses import FileResponse

import services
import videos
from auth import AdminUser, CurrentUser, OptionalUser, SessionDep
from models import Lesson
from problem import errors
from schemas import (
    CourseProgressOut,
    LessonAdminOut,
    LessonDetailOut,
    LessonIn,
    LessonPublicOut,
    PositionIn,
    ProgressIn,
)

router = APIRouter(tags=["lessons"])
log = logging.getLogger("catalog.videos")


def public_view(lesson: Lesson) -> LessonPublicOut:
    return LessonPublicOut(
        id=lesson.id,
        position=lesson.position,
        title=lesson.title,
        duration_seconds=lesson.duration_seconds,
        is_preview=lesson.is_preview,
    )


def admin_view(lesson: Lesson) -> LessonAdminOut:
    return LessonAdminOut(
        **public_view(lesson).model_dump(),
        description=lesson.description,
        has_video=lesson.has_video,
        video_type=lesson.video_type,
        video_size=lesson.video_size,
    )


@router.get(
    "/courses/{course_id}/lessons",
    # each item is built as one model or the other, explicitly: a guest never
    # gets the admin fields, whatever the union would accept
    response_model=list[LessonAdminOut | LessonPublicOut],
    summary="The lessons of a course (admin: with drafts and file details)",
    responses=errors("404 course-not-found"),
)
def list_lessons(course_id: str, db: SessionDep, user: OptionalUser):
    is_admin = user is not None and user.role == "admin"
    lessons = services.list_lessons(db, course_id, include_drafts=is_admin)
    view = admin_view if is_admin else public_view
    return [view(lesson) for lesson in lessons]


@router.post(
    "/courses/{course_id}/lessons",
    response_model=LessonAdminOut,
    status_code=201,
    summary="Create a draft lesson; the video is uploaded separately (admin)",
    responses=errors("401", "403", "404 course-not-found", "422"),
)
def create_lesson(course_id: str, data: LessonIn, db: SessionDep, _: AdminUser):
    return admin_view(services.create_lesson(db, course_id, data.model_dump()))


@router.get(
    "/lessons/{lesson_id}",
    response_model=LessonDetailOut,
    summary="Lesson details (enrolled students and admin; a preview: anyone signed in)",
    responses=errors("401", "403", "404 lesson-not-found", "422"),
)
def get_lesson(lesson_id: int, db: SessionDep, user: CurrentUser):
    lesson = services.get_lesson(db, user, lesson_id)
    services.require_lesson_access(db, user, lesson)
    return LessonDetailOut(
        **public_view(lesson).model_dump(),
        course_id=lesson.course_id,
        description=lesson.description,
        has_video=lesson.has_video,
        position_seconds=services.my_position(db, user, lesson),
        tracks_position=services.can_save_position(db, user, lesson),
    )


@router.put(
    "/lessons/{lesson_id}",
    response_model=LessonAdminOut,
    summary="Edit a lesson (admin)",
    responses=errors("401", "403", "404 lesson-not-found", "422"),
)
def update_lesson(lesson_id: int, data: LessonIn, db: SessionDep, user: AdminUser):
    changes = data.model_dump()
    if changes["position"] is None:
        del changes["position"]  # keeps its place
    return admin_view(services.update_lesson(db, user, lesson_id, changes))


@router.delete(
    "/lessons/{lesson_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a lesson with its progress marks and its video file (admin)",
    responses=errors("401", "403", "404 lesson-not-found", "422"),
)
def delete_lesson(lesson_id: int, db: SessionDep, user: AdminUser):
    services.delete_lesson(db, user, lesson_id)


@router.put(
    "/lessons/{lesson_id}/video",
    response_model=LessonAdminOut,
    summary="Upload or replace the lesson video: the body is the file itself (admin)",
    description=(
        "The request body is the raw MP4 or WebM file, not multipart/form-data. "
        "The format is taken from the file's first bytes; Content-Type and any "
        "file name are ignored."
    ),
    responses=errors(
        "401",
        "403",
        "404 lesson-not-found",
        "413 video-too-large",
        "415 unsupported-video-type",
        "422",
    ),
)
async def upload_video(lesson_id: int, request: Request, db: SessionDep, user: AdminUser):
    # SEC-14: the token and the role (AdminUser) and the lesson are checked
    # before a single byte of the body is read; there is no body parameter, so
    # FastAPI does not read the body by itself
    lesson = services.get_lesson(db, user, lesson_id)
    stored = await videos.receive(request)
    return admin_view(services.attach_video(db, lesson, stored))


@router.get(
    "/lessons/{lesson_id}/video",
    response_class=FileResponse,
    summary="The lesson video with HTTP Range support (same access as the lesson)",
    responses={
        200: {"content": {"video/mp4": {}, "video/webm": {}}, "description": "The video"},
        206: {"description": "Partial Content: the requested byte range"},
        **errors("401", "403", "404 lesson-not-found video-not-found", "416", "422"),
    },
)
def get_video(lesson_id: int, db: SessionDep, user: CurrentUser):
    lesson = services.get_lesson(db, user, lesson_id)
    services.require_lesson_access(db, user, lesson)
    if lesson.video_key is None:
        # only admin gets here: for everyone else a draft does not exist
        raise services.ServiceError("video-not-found", "The lesson has no video yet")
    path = videos.path_for(lesson.video_key)
    if not path.is_file():
        # the record is alive but the file is gone: a log entry and 404, not 500
        log.error("video file missing for lesson %d (key %s)", lesson.id, lesson.video_key)
        raise services.ServiceError("video-not-found", "The video is not available")
    # FileResponse answers Range requests: 206 with Content-Range, 416 if invalid
    return FileResponse(
        path,
        media_type=videos.MEDIA_TYPES[lesson.video_type],
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private",
        },
    )


@router.put(
    "/lessons/{lesson_id}/progress",
    response_model=CourseProgressOut,
    summary="Mark a lesson as completed or not (an enrolled student)",
    responses=errors("401", "403", "404 lesson-not-found", "422"),
)
def set_progress(lesson_id: int, data: ProgressIn, db: SessionDep, user: CurrentUser):
    lesson = services.set_progress(db, user, lesson_id, data.completed)
    return services.course_progress(db, user, lesson.course_id)


@router.put(
    "/lessons/{lesson_id}/position",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Save where the student stopped in a lesson (an enrolled student)",
    responses=errors("401", "403", "404 lesson-not-found", "422"),
)
def save_position(lesson_id: int, data: PositionIn, db: SessionDep, user: CurrentUser) -> None:
    # the player calls this at most every 15 s and on pause; the place is
    # returned only to its owner, in GET /lessons/{id} and the progress
    services.save_position(db, user, lesson_id, data.position_seconds)


@router.get(
    "/courses/{course_id}/progress",
    response_model=CourseProgressOut,
    summary="The current user's progress in a course (zeros if not enrolled)",
    responses=errors("401", "404 course-not-found"),
)
def get_progress(course_id: str, db: SessionDep, user: CurrentUser):
    return services.course_progress(db, user, course_id)
