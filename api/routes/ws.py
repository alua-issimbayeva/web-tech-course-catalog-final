"""The WebSocket channel and its tickets (RT-01..RT-03)."""

import json

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

import realtime
from auth import CurrentUser
from config import settings
from logs import security_event
from problem import errors
from schemas import WsTicket

router = APIRouter(tags=["real time"])


@router.post(
    "/ws/ticket",
    response_model=WsTicket,
    summary="A one-time ticket for the WebSocket (30 s)",
    responses=errors("401"),
)
def ws_ticket(user: CurrentUser) -> WsTicket:
    # The Next.js server asks for it with the session's JWT and gives the browser
    # only the ticket: the JWT never appears in a WebSocket address (RT-02).
    return WsTicket(ticket=realtime.issue_ticket(user.id), expires_in=realtime.TICKET_SECONDS)


def is_ping(text: str) -> bool:
    try:
        return json.loads(text) == {"type": "ping"}
    except ValueError:
        return False


@router.websocket("/ws")
async def events(websocket: WebSocket) -> None:
    # Cross-Site WebSocket Hijacking: a page on another site could open this
    # socket from a victim's browser, so the handshake's Origin must be ours.
    origin = websocket.headers.get("origin")
    if origin != settings.frontend_origin:
        security_event("ws-refused", reason="origin", origin=origin)
        await websocket.close(code=realtime.POLICY_VIOLATION)  # before accept: HTTP 403
        return
    user_id = realtime.redeem_ticket(websocket.query_params.get("ticket"))
    if user_id is None:
        security_event("ws-refused", reason="ticket")
        await websocket.close(code=4401)  # before accept: HTTP 403
        return

    await websocket.accept()
    if not realtime.hub.add(user_id, websocket):
        security_event("ws-refused", reason="too-many-connections", user=user_id)
        await websocket.close(code=realtime.TOO_MANY_CONNECTIONS)
        return
    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break
            text = message.get("text")
            # RT-03: the client may only ping; anything else, or anything big, ends it
            if text is None or len(text.encode()) > realtime.MAX_MESSAGE_BYTES or not is_ping(text):
                await websocket.close(code=realtime.POLICY_VIOLATION)
                break
            await websocket.send_text('{"type":"pong"}')
    except WebSocketDisconnect:
        pass
    finally:
        # closed or dropped: out of the registry at once
        realtime.hub.remove(user_id, websocket)
