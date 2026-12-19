"""Logging to stdout (SEC-12).

Security events (failed sign-ins, 401, 403, 429) are written with the time and the
e-mail or the user number. Passwords, tokens, keys and the texts of AI requests are
never passed to these functions.
"""

import logging
import sys

logging.basicConfig(
    stream=sys.stdout,
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)


class HideQueryStrings(logging.Filter):
    """Uvicorn's access log without query strings.

    They can carry what must not be logged: the search text of /search?q=... (an AI
    request) and the one-time ticket of /ws?ticket=... . The path stays.
    """

    @staticmethod
    def hide(value: object) -> object:
        if isinstance(value, str) and value.startswith("/") and "?" in value:
            return value.partition("?")[0] + "?[hidden]"
        return value

    def filter(self, record: logging.LogRecord) -> bool:
        # the path is one of the arguments: (client, method, path, version, status)
        # for HTTP, (client, path, ...) for a WebSocket handshake
        if isinstance(record.args, tuple):
            record.args = tuple(self.hide(arg) for arg in record.args)
        return True


# uvicorn configures its loggers before importing the app, so the filter added
# here stays; for WebSocket handshakes it logs through uvicorn.error
for name in ("uvicorn.access", "uvicorn.error"):
    logging.getLogger(name).addFilter(HideQueryStrings())

security_log = logging.getLogger("catalog.security")
app_log = logging.getLogger("catalog")


def security_event(event: str, **fields) -> None:
    details = " ".join(f"{name}={value}" for name, value in fields.items() if value is not None)
    security_log.info("%s %s", event, details)
