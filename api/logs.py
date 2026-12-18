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

security_log = logging.getLogger("catalog.security")
app_log = logging.getLogger("catalog")


def security_event(event: str, **fields) -> None:
    details = " ".join(f"{name}={value}" for name, value in fields.items() if value is not None)
    security_log.info("%s %s", event, details)
