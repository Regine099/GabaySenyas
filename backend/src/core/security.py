"""Password hashing, JWT creation/verification, and role guards (learner, teacher, admin)."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from src.core.config import settings
from src.core.database import get_db
from src.core.errors import AppError
from src.modules.users.users_model import User

JWT_ALGORITHM = "HS256"

_bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:  # malformed hash or password over bcrypt's 72-byte limit
        return False


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id),
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_expire_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise AppError(401, "UNAUTHENTICATED", "Please sign in.")
    try:
        payload = jwt.decode(creds.credentials, settings.jwt_secret, algorithms=[JWT_ALGORITHM])
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise AppError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.")
    user = db.get(User, user_id)
    if user is None:
        raise AppError(401, "UNAUTHENTICATED", "Your session has expired. Please sign in again.")
    if not user.is_active:
        raise AppError(403, "ACCOUNT_INACTIVE", "This account has been deactivated.")
    return user


def require_role(*roles: str):
    """Dependency factory: `Depends(require_role("admin"))`."""

    def guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise AppError(403, "FORBIDDEN", "You do not have access to this page.")
        return user

    return guard
