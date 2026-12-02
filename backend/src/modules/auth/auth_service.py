from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.core.errors import AppError
from src.core.security import create_access_token, hash_password, verify_password
from src.modules.users.users_model import ROLE_ADMIN, ROLE_TEACHER, User
from src.modules.users.users_schema import UserOut

from .auth_schema import LoginIn, RegisterIn

# Checked against when the email is unknown, so a missing account takes as long as a wrong password.
_DUMMY_HASH = hash_password("timing-equalizer")


def _session(user: User) -> dict:
    return {"access_token": create_access_token(user), "user": UserOut.model_validate(user).model_dump()}


def register(db: Session, body: RegisterIn) -> dict:
    if db.scalar(select(User.id).where(User.email == body.email)) is not None:
        raise AppError(409, "EMAIL_TAKEN", "An account with this email already exists.")
    user = User(name=body.name, email=body.email, password_hash=hash_password(body.password), role=body.role)
    db.add(user)
    try:
        db.commit()
    except IntegrityError:  # two sign-ups with the same email at once
        db.rollback()
        raise AppError(409, "EMAIL_TAKEN", "An account with this email already exists.")
    db.refresh(user)
    return _session(user)


def login(db: Session, body: LoginIn) -> dict:
    user = db.scalar(select(User).where(User.email == body.email))
    if user is None:
        verify_password(body.password, _DUMMY_HASH)
        raise AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.")
    if not verify_password(body.password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "Incorrect email or password.")
    if not user.is_active:
        raise AppError(403, "ACCOUNT_INACTIVE", "This account has been deactivated. Contact an administrator.")
    # Checked only after the password, so a stranger can't learn an account's type.
    if body.role and user.role not in (body.role, ROLE_ADMIN):
        label = "an FSL Teacher" if user.role == ROLE_TEACHER else "a Signer"
        raise AppError(403, "WRONG_ACCOUNT_TYPE", f"This account is registered as {label}. Choose that option to sign in.")
    return _session(user)
