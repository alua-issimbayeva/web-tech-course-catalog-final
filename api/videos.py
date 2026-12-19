"""Video files on the server disk (VID-03, VID-04, SEC-14).

Files live in VIDEO_DIR (a named Docker volume) as <random UUID>.mp4 or .webm.
The directory is never served as static files: a video leaves the server only
through GET /lessons/{id}/video, after the permission check. The client's file
name and Content-Type are never used: the format comes from the file's first bytes.
"""

import logging
import re
import uuid
from dataclasses import dataclass
from pathlib import Path

import anyio
from starlette.requests import ClientDisconnect, Request

from config import settings
from errors import ServiceError

log = logging.getLogger("catalog.videos")

# MP4 (ISO BMFF): bytes 4-7 are "ftyp"; WebM (Matroska/EBML): starts with 1A 45 DF A3
SIGNATURE_BYTES = 12
KEY_PATTERN = re.compile(r"^[0-9a-f]{32}\.(mp4|webm)$")
MEDIA_TYPES = {"mp4": "video/mp4", "webm": "video/webm"}


def video_dir() -> Path:
    path = settings.video_dir
    path.mkdir(parents=True, exist_ok=True)
    return path


def detect_type(head: bytes) -> str | None:
    """The format by the signature at the start of the file, or None."""
    if len(head) >= 8 and head[4:8] == b"ftyp":
        return "mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    return None


def path_for(key: str) -> Path:
    """The file of a stored key. The key is ours (a UUID), but it is checked anyway."""
    if not KEY_PATTERN.match(key):
        raise ValueError("invalid video key")
    return video_dir() / key


def delete_file(key: str | None) -> None:
    if key is None:
        return
    try:
        path_for(key).unlink(missing_ok=True)
    except OSError as exc:
        # the key, not the path: the path does not go to the log (SEC-14)
        log.error("could not delete video %s: %s", key, type(exc).__name__)


@dataclass
class StoredVideo:
    key: str
    type: str
    size: int


def _too_large() -> ServiceError:
    return ServiceError(
        "video-too-large", f"The video is larger than {settings.max_video_mb} MB"
    )


async def receive(request: Request) -> StoredVideo:
    """Stream the request body to disk; called only after the permission check.

    The body is read chunk by chunk with a byte count and never held in memory
    as a whole. It is written under a temporary name and gets its final name only
    after the signature and size checks; on any failure (wrong type, over the
    limit, a dropped connection) the partial file is deleted.
    """
    limit = settings.max_video_bytes
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > limit:
        # refused before reading a single byte of the body
        raise _too_large()

    directory = video_dir()
    file_id = uuid.uuid4().hex
    temp = directory / f".upload-{file_id}.part"
    size = 0
    head = b""
    kind: str | None = None
    try:
        async with await anyio.open_file(temp, "wb") as out:
            async for chunk in request.stream():
                if not chunk:
                    continue
                size += len(chunk)
                if size > limit:
                    raise _too_large()
                if kind is None:
                    head += chunk[: SIGNATURE_BYTES - len(head)]
                    if len(head) >= SIGNATURE_BYTES:
                        kind = detect_type(head)
                        if kind is None:
                            raise ServiceError(
                                "unsupported-video-type", "Only MP4 and WebM videos are accepted"
                            )
                await out.write(chunk)
        if kind is None:
            # a body shorter than the signature
            kind = detect_type(head)
        if kind is None or size == 0:
            raise ServiceError("unsupported-video-type", "Only MP4 and WebM videos are accepted")
        key = f"{file_id}.{kind}"
        # the final name only after every check passed
        await anyio.Path(temp).rename(directory / key)
        return StoredVideo(key=key, type=kind, size=size)
    except ClientDisconnect:
        log.warning("video upload interrupted after %d bytes", size)
        raise
    finally:
        # a no-op after a successful rename
        await anyio.Path(temp).unlink(missing_ok=True)
