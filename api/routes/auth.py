"""Registration, sign-in and the current user (FR-03, SEC-02, SEC-03)."""

from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

import ratelimit
import services
from auth import CurrentUser, SessionDep, unauthorized
from config import settings
from logs import security_event
from models import User
from problem import errors
from schemas import RegisterIn, Token, UserOut
from security import DUMMY_HASH, create_access_token, password_hash

router = APIRouter(tags=["auth"])

# SEC-03: at most 5 failed attempts per 15 minutes per e-mail
LOGIN_LIMIT = 5
LOGIN_WINDOW = timedelta(minutes=15)


def token_for(user: User) -> Token:
    return Token(
        access_token=create_access_token(user.id),
        expires_in=settings.access_token_minutes * 60,
    )


def authenticate(db: Session, email: str, password: str) -> User | None:
    user = db.scalar(select(User).where(User.email == email))
    # a hash is verified in every outcome: the response time must not reveal
    # whether the e-mail is registered
    hashed = user.password_hash if user else DUMMY_HASH
    valid = password_hash.verify(password, hashed)
    return user if user and valid else None


@router.post(
    "/auth/register",
    response_model=Token,
    status_code=201,
    summary="Register a student account and sign in",
    responses=errors("409 email-taken", "422"),
)
def register(data: RegisterIn, db: SessionDep):
    user = services.register(db, data.email, data.name, data.password)
    # signed in right away: the response is the same token as after /auth/login
    return token_for(user)


@router.post(
    "/auth/login",
    response_model=Token,
    summary="Sign in with e-mail (username) and password",
    responses=errors("401", "422", "429 rate-limited"),
)
def login(
    request: Request,
    form: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: SessionDep,
):
    email = services.normalize_email(form.username)
    request.state.login_email = email
    key = f"login:{email}"
    # checked before the password: a locked address gets 429 even with the
    # right password, so guessing gains nothing during the lock
    ratelimit.check(db, key, LOGIN_LIMIT, LOGIN_WINDOW)
    user = authenticate(db, email, form.password)
    if user is None:
        ratelimit.hit(db, key, LOGIN_WINDOW)
        security_event("login-failed", email=email)
        # one text for every failure: no hint whether the e-mail exists
        raise unauthorized("Incorrect email or password")
    ratelimit.reset(db, key)
    return token_for(user)


@router.get(
    "/me",
    response_model=UserOut,
    summary="The signed-in user",
    responses=errors("401"),
)
def read_me(user: CurrentUser):
    return UserOut(
        id=user.id,
        email=user.email,
        role=user.role,
        student_id=user.student_id,
        name=user.student.name if user.student else None,
    )
