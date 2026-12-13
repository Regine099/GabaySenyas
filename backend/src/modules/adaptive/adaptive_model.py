from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Index, Integer, String, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base

MODE_LEARN = "learn"
MODE_REVIEW = "review"
MODE_QUIZ = "quiz"  # rows from before section quizzes may still say "checkpoint"


def _now() -> datetime:
    return datetime.now(timezone.utc)


class SignAttempt(Base):
    """One try at a sign: in Learn (the first one places the letter), a section quiz, or review."""

    __tablename__ = "sign_attempts"
    __table_args__ = (Index("ix_sign_attempts_learner_sign", "learner_id", "sign_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    sign_id: Mapped[int] = mapped_column(ForeignKey("signs.id", ondelete="CASCADE"))
    mode: Mapped[str] = mapped_column(String(10))
    review_session: Mapped[int | None] = mapped_column(Integer)  # review mode only
    accepted: Mapped[bool] = mapped_column(Boolean)  # false: "Don't know"
    time_ms: Mapped[int] = mapped_column(Integer)  # first hand detection to acceptance (or give-up)
    resets: Mapped[int] = mapped_column(Integer)  # times the hold fell back to 0
    avg_confidence: Mapped[float | None] = mapped_column(Float)  # over right-letter predictions
    hint_used: Mapped[bool | None] = mapped_column(Boolean)  # opened the hidden guide picture (mastering)
    confused_with: Mapped[str | None] = mapped_column(String(4))  # the wrong letter the camera saw most, if any
    outcome: Mapped[str] = mapped_column(String(10))  # easy | struggled | failed
    box_after: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


def upgrade_schema(engine: Engine) -> None:
    """Add columns newer than the first version of sign_attempts (nullable, so old rows stay valid)."""
    have = {c["name"] for c in inspect(engine).get_columns("sign_attempts")}
    missing = [(name, sql) for name, sql in (("hint_used", "BOOLEAN"), ("confused_with", "VARCHAR(4)")) if name not in have]
    if not missing:
        return
    with engine.begin() as conn:
        for name, sql in missing:
            conn.execute(text(f"ALTER TABLE sign_attempts ADD COLUMN {name} {sql}"))
