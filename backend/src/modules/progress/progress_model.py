from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Mapped, mapped_column

from src.core.database import Base

STATUS_NOT_STARTED = "not_started"
STATUS_IN_PROGRESS = "in_progress"
STATUS_NEEDS_PRACTICE = "needs_practice"
STATUS_MASTERED = "mastered"


def _now() -> datetime:
    return datetime.now(timezone.utc)


class LearnerSignProgress(Base):
    __tablename__ = "learner_sign_progress"
    __table_args__ = (UniqueConstraint("learner_id", "sign_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    sign_id: Mapped[int] = mapped_column(ForeignKey("signs.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default=STATUS_NOT_STARTED)
    attempts_count: Mapped[int] = mapped_column(Integer, default=0)
    correct_count: Mapped[int] = mapped_column(Integer, default=0)
    best_score: Mapped[float | None] = mapped_column(Float)
    recent_avg: Mapped[float | None] = mapped_column(Float)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Leitner review box, 1 (weakest) to 5 (mastered). Set by the first Learn attempt; see adaptive_service.
    box: Mapped[int | None] = mapped_column(Integer)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)


def upgrade_schema(engine: Engine) -> None:
    """Add `learner_sign_progress.box` to databases created before it existed (nullable, so old rows stay valid)."""
    if "box" in {c["name"] for c in inspect(engine).get_columns("learner_sign_progress")}:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE learner_sign_progress ADD COLUMN box INTEGER"))


class LearnerExamProgress(Base):
    """A signer's practical exam for one lesson: the attempt in progress (one result per word, so it can
    be resumed) and the best finished attempt."""
    __tablename__ = "learner_exam_progress"
    __table_args__ = (UniqueConstraint("learner_id", "lesson_id"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    learner_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    lesson_id: Mapped[int] = mapped_column(ForeignKey("lessons.id", ondelete="CASCADE"), index=True)
    results: Mapped[list[str]] = mapped_column(JSON, default=list)  # "passed" | "skipped", one per word done
    total_words: Mapped[int] = mapped_column(Integer)
    attempts_count: Mapped[int] = mapped_column(Integer, default=0)  # finished attempts
    best_passed: Mapped[int | None] = mapped_column(Integer)
    last_finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now, onupdate=_now)

    @property
    def finished(self) -> bool:
        return len(self.results) >= self.total_words


def exam_out(lesson_id: int, e: LearnerExamProgress | None) -> dict:
    """A signer's practical exam for one lesson as the API returns it (empty if never started)."""
    return {
        "lesson_id": lesson_id,
        "results": e.results if e else [],
        "total_words": e.total_words if e else None,
        "attempts_count": e.attempts_count if e else 0,
        "best_passed": e.best_passed if e else None,
        "last_finished_at": e.last_finished_at.isoformat() if e and e.last_finished_at else None,
    }
