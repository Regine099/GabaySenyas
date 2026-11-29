from datetime import datetime, timezone

from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from src.core.database import Base

def _now() -> datetime:
    return datetime.now(timezone.utc)

class Lesson(Base):
    __tablename__ = "lessons"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(100), unique=True)
    description: Mapped[str] = mapped_column(Text, default="")
    difficulty_level: Mapped[int] = mapped_column(Integer, default=1)
    order_index: Mapped[int] = mapped_column(Integer)
    review_status: Mapped[str] = mapped_column(String(20), default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    signs: Mapped[list["Sign"]] = relationship(
        back_populates="lesson", order_by="Sign.order_index", cascade="all, delete-orphan"
    )

class Sign(Base):
    __tablename__ = "signs"
    __table_args__ = (UniqueConstraint("lesson_id", "gloss"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    gloss: Mapped[str] = mapped_column(String(50))            # "A"
    meaning_en: Mapped[str] = mapped_column(String(100))      # "Letter A"
    motion_type: Mapped[str] = mapped_column(String(10))      # static | dynamic
    demo_media_url: Mapped[str | None] = mapped_column(String(255))
    tip: Mapped[str | None] = mapped_column(Text)
    order_index: Mapped[int] = mapped_column(Integer)
    review_status: Mapped[str] = mapped_column(String(20), default="draft")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    lesson: Mapped[Lesson] = relationship(back_populates="signs")
    steps: Mapped[list["SignStep"]] = relationship(
        order_by="SignStep.step_number", cascade="all, delete-orphan"
    )

class SignStep(Base):
    __tablename__ = "sign_steps"
    __table_args__ = (UniqueConstraint("sign_id", "step_number"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    sign_id: Mapped[int] = mapped_column(ForeignKey("signs.id", ondelete="CASCADE"), index=True)
    step_number: Mapped[int] = mapped_column(Integer)
    instruction: Mapped[str] = mapped_column(Text)