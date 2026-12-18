"""REST: every error in the Problem Details format (RFC 9457, API-01).

The type is https://example.com/problems/<code>; the code is the same one that
GraphQL puts into userErrors. 500 and 503 carry no traceback, SQL text or
connection address (SEC-12): those go only to the server log.
"""

import logging
from http import HTTPStatus

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.exc import DBAPIError, OperationalError
from starlette.exceptions import HTTPException as StarletteHTTPException

from logs import security_event
from services import AccessDenied, ServiceError

BASE = "https://example.com/problems/"
log = logging.getLogger("catalog.errors")

# service error code -> (HTTP status, title)
PROBLEMS = {
    "email-taken": (409, "E-mail already registered"),
    "already-enrolled": (409, "Already enrolled"),
    "course-id-taken": (409, "Course id already taken"),
    "course-has-enrollments": (409, "Course has enrollments"),
    "course-not-found": (404, "Course not found"),
    "student-not-found": (404, "Student not found"),
    "enrollment-not-found": (404, "Enrollment not found"),
    "lesson-not-found": (404, "Lesson not found"),
    "video-not-found": (404, "Video not found"),
    "video-too-large": (413, "Video too large"),
    "unsupported-video-type": (415, "Unsupported video type"),
    "rate-limited": (429, "Too many requests"),
    "ai-bad-response": (502, "AI returned an invalid response"),
    "ai-unavailable": (503, "AI is unavailable"),
}

# HTTP status -> code, for errors raised as HTTPException
STATUS_CODES = {
    400: "bad-request",
    401: "unauthorized",
    403: "forbidden",
    404: "not-found",
    405: "method-not-allowed",
    413: "payload-too-large",
    415: "unsupported-media-type",
    416: "range-not-satisfiable",
    422: "validation-error",
    429: "rate-limited",
    500: "internal-error",
    503: "service-unavailable",
}


def problem(
    request: Request,
    status: int,
    code: str,
    title: str | None = None,
    detail: str | None = None,
    headers: dict | None = None,
    **extra,
) -> JSONResponse:
    body = {
        "type": BASE + code,
        "title": title or HTTPStatus(status).phrase,
        "status": status,
    }
    if detail is not None:
        body["detail"] = detail
    body["instance"] = request.url.path
    body.update(extra)
    return JSONResponse(
        body, status_code=status, headers=headers, media_type="application/problem+json"
    )


def field_errors(exc: RequestValidationError) -> list[dict]:
    """[{field, message}] without the submitted values (a password must not echo back)."""
    result = []
    for err in exc.errors():
        loc = [str(part) for part in err["loc"]]
        # "body", "query", "path" say where the field was, not what it is called
        if loc and loc[0] in ("body", "query", "path", "header", "cookie"):
            loc = loc[1:]
        result.append({"field": ".".join(loc) or "body", "message": err["msg"]})
    return result


def _user_id(request: Request):
    return getattr(request.state, "user_id", None)


def install(app: FastAPI) -> None:
    @app.exception_handler(ServiceError)
    async def on_service_error(request: Request, exc: ServiceError):
        status, title = PROBLEMS[exc.code]
        headers = None
        if exc.retry_after is not None:
            headers = {"Retry-After": str(exc.retry_after)}
            security_event(
                "rate-limited",
                path=request.url.path,
                user=_user_id(request),
                email=getattr(request.state, "login_email", None),
            )
        return problem(request, status, exc.code, title, exc.message, headers)

    @app.exception_handler(AccessDenied)
    async def on_access_denied(request: Request, exc: AccessDenied):
        security_event("forbidden", status=403, path=request.url.path, user=_user_id(request))
        return problem(request, 403, "forbidden", detail=exc.message)

    @app.exception_handler(RequestValidationError)
    async def on_validation_error(request: Request, exc: RequestValidationError):
        return problem(
            request,
            422,
            "validation-error",
            "Validation failed",
            "The request contains invalid fields",
            errors=field_errors(exc),
        )

    @app.exception_handler(StarletteHTTPException)
    async def on_http_error(request: Request, exc: StarletteHTTPException):
        status = exc.status_code
        if status in (401, 403):
            security_event(
                "unauthorized" if status == 401 else "forbidden",
                status=status,
                path=request.url.path,
                user=_user_id(request),
            )
        title = HTTPStatus(status).phrase
        detail = exc.detail if exc.detail != title else None
        code = STATUS_CODES.get(status, "error")
        return problem(request, status, code, title, detail, exc.headers)

    @app.exception_handler(OperationalError)
    async def on_database_down(request: Request, exc: OperationalError):
        # the message of a connection error contains the host and the port: log
        # only the class name, never send any of it to the client
        log.error("database unavailable: %s", type(exc.orig).__name__)
        return problem(
            request,
            503,
            "service-unavailable",
            detail="The service is temporarily unavailable, try again later",
        )

    @app.exception_handler(DBAPIError)
    async def on_database_error(request: Request, exc: DBAPIError):
        log.error("database error: %s", type(exc.orig).__name__)
        return problem(request, 500, "internal-error", detail="Internal error")

    @app.exception_handler(Exception)
    async def on_unexpected(request: Request, exc: Exception):
        log.exception("unexpected error on %s %s", request.method, request.url.path)
        return problem(request, 500, "internal-error", detail="Internal error")


# --- OpenAPI: the error responses of a route (DOC-05) ---------------------------


class FieldError(BaseModel):
    field: str
    message: str


class ProblemOut(BaseModel):
    type: str
    title: str
    status: int
    detail: str | None = None
    instance: str | None = None
    errors: list[FieldError] | None = None


def errors(*items: str) -> dict:
    """errors("401", "404 course-not-found", "409 already-enrolled email-taken")."""
    result: dict = {}
    for item in items:
        status, *codes = item.split()
        description = HTTPStatus(int(status)).phrase
        if codes:
            description += ": " + ", ".join(codes)
        result[int(status)] = {
            "model": ProblemOut,
            "description": description,
            "content": {"application/problem+json": {}},
        }
    return result
