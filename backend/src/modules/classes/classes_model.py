import secrets
from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.database import Base
from src.modules.lessons.lessons_model import Lesson

# No 0/O or 1/I/L, so a code read aloud or copied off a board is hard to mistype.
_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
JOIN_CODE_LENGTH = 6


def _now() -> datetime:
    return datetime.now(timezone.utc)


def new_join_code() -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(JOIN_CODE_LENGTH))


class Class(Base):
    __tablename__ = "classes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(Text, default="")
    # Signers type this to join the class.
    join_code: Mapped[str] = mapped_column(String(JOIN_CODE_LENGTH), unique=True, default=new_join_code)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    deployments: Mapped[list["ClassLesson"]] = relationship(
        order_by="ClassLesson.deployed_at", cascade="all, delete-orphan"
    )
    members: Mapped[list["ClassMember"]] = relationship(cascade="all, delete-orphan")


class ClassLesson(Base):
    """A lesson package (a lesson and all its signs) deployed to a class."""

    __tablename__ = "class_lessons"
    __table_args__ = (UniqueConstraint("class_id", "lesson_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    deployed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    lesson: Mapped[Lesson] = relationship()


class ClassMember(Base):
    """A signer (learner) who joined a class."""

    __tablename__ = "class_members"
    __table_args__ = (UniqueConstraint("class_id", "learner_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    class_id: Mapped[int] = mapped_column(ForeignKey("classes.id", ondelete="CASCADE"), index=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


def upgrade_schema(engine: Engine) -> None:
    """Add `classes.join_code` to databases created before it existed, giving old classes a code."""
    if "join_code" in {c["name"] for c in inspect(engine).get_columns("classes")}:
        return
    with engine.begin() as conn:
        conn.execute(text(f"ALTER TABLE classes ADD COLUMN join_code VARCHAR({JOIN_CODE_LENGTH})"))
        used: set[str] = set()
        for (class_id,) in conn.execute(text("SELECT id FROM classes")).all():
            code = new_join_code()
            while code in used:
                code = new_join_code()
            used.add(code)
            conn.execute(text("UPDATE classes SET join_code = :c WHERE id = :i"), {"c": code, "i": class_id})
        conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_classes_join_code ON classes (join_code)"))
