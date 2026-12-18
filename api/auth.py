"""Who is calling: FastAPI dependencies for the token and the role."""

from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from db import get_db
from models import User
from security import read_access_token

SessionDep = Annotated[Session, Depends(get_db)]
# auto_error=False: no header -> None instead of an automatic 401; we decide
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login", auto_error=False)


def unauthorized(detail: str) -> HTTPException:
    # RFC 9110, §15.5.2: a 401 must carry WWW-Authenticate
    return HTTPException(401, detail, headers={"WWW-Authenticate": "Bearer"})


def user_from_token(db: Session, token: str) -> User:
    """The user behind a token, or 401. The role is read from the database."""
    try:
        user_id = read_access_token(token)
    except jwt.InvalidTokenError:
        raise unauthorized("Invalid or expired token") from None
    user = db.get(User, user_id)
    if user is None:
        raise unauthorized("Invalid or expired token")
    return user


def get_optional_user(
    request: Request,
    token: Annotated[str | None, Depends(oauth2_scheme)],
    db: SessionDep,
) -> User | None:
    if token is None:
        return None  # anonymous: the caller decides whether that is acceptable
    user = user_from_token(db, token)
    # for the security log: who received a 403 or a 429
    request.state.user_id = user.id
    return user


def get_current_user(user: Annotated[User | None, Depends(get_optional_user)]) -> User:
    if user is None:
        raise unauthorized("Not authenticated")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_optional_user)]


def require_admin(user: CurrentUser) -> User:
    # the role comes from the database (user.role), not from the token
    if user.role != "admin":
        # 403 without WWW-Authenticate: logging in again changes nothing
        raise HTTPException(403, "Admin role required")
    return user


AdminUser = Annotated[User, Depends(require_admin)]
