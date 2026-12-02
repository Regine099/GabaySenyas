from pydantic import BaseModel, Field, field_validator


class ClassIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=1000)
    # Lesson package to deploy right away (optional; more can be deployed later).
    lesson_id: int | None = None

    @field_validator("name", "description", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v


class JoinIn(BaseModel):
    code: str = Field(min_length=1, max_length=20)

    @field_validator("code", mode="before")
    @classmethod
    def _normalize(cls, v):
        return v.strip().upper() if isinstance(v, str) else v
