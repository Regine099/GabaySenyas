from typing import Literal

from pydantic import BaseModel, EmailStr, Field, field_validator

MIN_PASSWORD = 8
MAX_PASSWORD_BYTES = 72  # bcrypt ignores anything past 72 bytes; reject instead of silently truncating


def _normalize_email(v: str) -> str:
    return v.strip().lower()


class RegisterIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(min_length=MIN_PASSWORD)
    # Self-sign-up may only pick these; "admin" (or anything else) is rejected with 422.
    role: Literal["learner", "teacher"] = "learner"

    @field_validator("name", mode="before")
    @classmethod
    def _strip_name(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("email", mode="before")
    @classmethod
    def _email(cls, v):
        return _normalize_email(v) if isinstance(v, str) else v

    @field_validator("password")
    @classmethod
    def _password_bytes(cls, v: str) -> str:
        if len(v.encode("utf-8")) > MAX_PASSWORD_BYTES:
            raise ValueError(f"Password is too long (max {MAX_PASSWORD_BYTES} bytes).")
        return v


class LoginIn(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=256)
    # Account type picked on the sign-in page; omitted means "any". Checked after the password.
    role: Literal["learner", "teacher"] | None = None

    @field_validator("email", mode="before")
    @classmethod
    def _email(cls, v):
        return _normalize_email(v) if isinstance(v, str) else v
