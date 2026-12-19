"""The two kinds of refusal that services raise; neither knows about HTTP."""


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
