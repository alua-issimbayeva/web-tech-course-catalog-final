"""Real-time events over WebSocket (RT-01..RT-03).

One process holds everything here in memory: the one-time tickets and the open
connections. That is enough for the single uvicorn process the project runs; with
two API instances a like on one would not reach clients of the other, and the fix
(PostgreSQL LISTEN/NOTIFY or Redis pub/sub between instances) is described in
docs/ARCHITECTURE.md.
"""

import asyncio
import json
import logging
import secrets
import threading
import time
from collections import defaultdict
from dataclasses import dataclass

from fastapi import WebSocket

log = logging.getLogger("catalog.realtime")

TICKET_SECONDS = 30
MAX_CONNECTIONS_PER_USER = 5
MAX_MESSAGE_BYTES = 1024

# Close codes (RFC 6455 and the 4000-4999 range for the application)
POLICY_VIOLATION = 1008
TOO_MANY_CONNECTIONS = 4429


# --- tickets (RT-02) -----------------------------------------------------------


@dataclass
class Ticket:
    user_id: int
    expires_at: float


_tickets: dict[str, Ticket] = {}
_tickets_lock = threading.Lock()


def issue_ticket(user_id: int) -> str:
    """A random one-time ticket; the JWT itself never goes into the WebSocket URL."""
    ticket = secrets.token_urlsafe(32)
    now = time.monotonic()
    with _tickets_lock:
        for key in [key for key, value in _tickets.items() if value.expires_at < now]:
            del _tickets[key]
        _tickets[ticket] = Ticket(user_id, now + TICKET_SECONDS)
    return ticket


def redeem_ticket(ticket: str | None) -> int | None:
    """The user of a valid ticket, which stops working at once; None otherwise."""
    if not ticket:
        return None
    with _tickets_lock:
        found = _tickets.pop(ticket, None)
    if found is None or found.expires_at < time.monotonic():
        return None
    return found.user_id


# --- connections and broadcasting (RT-01, RT-03) ---------------------------------


class Hub:
    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        """Remember the server's event loop, so threads can hand events to it."""
        self._loop = loop

    def count(self, user_id: int) -> int:
        return len(self._connections.get(user_id, ()))

    def add(self, user_id: int, websocket: WebSocket) -> bool:
        if self.count(user_id) >= MAX_CONNECTIONS_PER_USER:
            return False
        self._connections[user_id].add(websocket)
        return True

    def remove(self, user_id: int, websocket: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if sockets is None:
            return
        sockets.discard(websocket)
        if not sockets:
            del self._connections[user_id]

    async def broadcast(self, event: dict) -> None:
        message = json.dumps(event, separators=(",", ":"))
        for user_id, sockets in list(self._connections.items()):
            for websocket in list(sockets):
                try:
                    await websocket.send_text(message)
                except Exception:
                    # one broken client is dropped; the others still get the event
                    self.remove(user_id, websocket)

    def publish(self, event: dict) -> None:
        """Send an event to every client; safe from any thread, never blocks.

        Services call it after a successful commit. Outside the server (seed.py,
        migrations) there is no loop and nobody to tell, so it does nothing.
        """
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        asyncio.run_coroutine_threadsafe(self.broadcast(event), loop)


hub = Hub()


def publish(event_type: str, **fields) -> None:
    """RT-01: an event of the public catalog. Fields are ids and counters only:
    no names and no e-mail addresses ever go into an event."""
    hub.publish({"type": event_type, **fields})
