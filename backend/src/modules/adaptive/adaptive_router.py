"""Adaptive learning endpoints: record an attempt (and get the system's decision back), and read the
learner's adaptive state (letter strengths, a pending checkpoint, the next review session)."""
from collections import defaultdict
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.security import get_current_user
from src.modules.classes.classes_access import require_visible_sign, visible_lessons
from src.modules.lessons.lessons_model import Lesson, Sign
from src.modules.progress.progress_model import STATUS_MASTERED, LearnerSignProgress
from src.modules.users.users_model import User

from . import adaptive_service as leitner
from .adaptive_model import MODE_CHECKPOINT, MODE_LEARN, MODE_REVIEW, SignAttempt

router = APIRouter(prefix="/api/v1/adaptive", tags=["adaptive"])


class AttemptIn(BaseModel):
    sign_id: int
    mode: Literal["learn", "review", "checkpoint"]
    review_session: int | None = Field(default=None, ge=1)
    accepted: bool
    time_ms: int = Field(ge=0, le=600_000)
    resets: int = Field(ge=0, le=100)
    avg_confidence: float | None = Field(default=None, ge=0, le=1)
    confused_with: str | None = Field(default=None, pattern=r"^[A-Z]{1,4}$")
    hint_used: bool = False

    @model_validator(mode="after")
    def _session_for_review(self):
        if self.mode == MODE_REVIEW and self.review_session is None:
            raise ValueError("review_session is required in review mode")
        if self.mode == MODE_LEARN and not self.accepted:
            raise ValueError("learn attempts are only recorded once the sign is accepted")
        return self


@router.post("/attempts")
def record_attempt(body: AttemptIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Save one attempt, update the letter's box, and return what the system decided."""
    require_visible_sign(db, user, body.sign_id)
    p = db.scalar(select(LearnerSignProgress).where(
        LearnerSignProgress.learner_id == user.id, LearnerSignProgress.sign_id == body.sign_id))
    if p is None:
        p = LearnerSignProgress(learner_id=user.id, sign_id=body.sign_id, attempts_count=0)
        db.add(p)

    # Boxes above 3 come from the earlier five-box scale: count them as Mastered.
    box_before = min(p.box, leitner.MASTERED_BOX) if p.box else None
    outcome = leitner.classify(body.accepted, body.time_ms, body.hint_used)
    placed = box_before is None and body.mode == MODE_LEARN
    if placed:
        # The first Learn attempt places the letter.
        p.box = leitner.place(outcome)
    else:
        # Every later attempt moves it (letters finished before boxes existed count as box 1).
        p.box = leitner.next_box(box_before or leitner.MIN_BOX, outcome)

    now = datetime.now(timezone.utc)
    p.attempts_count = (p.attempts_count or 0) + 1
    p.last_attempt_at = now
    db.add(SignAttempt(
        learner_id=user.id, sign_id=body.sign_id, mode=body.mode,
        review_session=body.review_session if body.mode == MODE_REVIEW else None,
        accepted=body.accepted, time_ms=body.time_ms, resets=body.resets,
        avg_confidence=body.avg_confidence, confused_with=body.confused_with, hint_used=body.hint_used,
        outcome=outcome, box_after=p.box, created_at=now,
    ))
    db.commit()

    state = _state(db, user)
    return {"data": {
        "sign_id": body.sign_id,
        "outcome": outcome,
        "placed": placed,
        "box_before": box_before,
        "box": p.box,
        "strength_before": leitner.strength(box_before),
        "strength": leitner.strength(p.box),
        "confused_with": body.confused_with,
        "new_since_checkpoint": state["new_since_checkpoint"],
        "checkpoint_every": leitner.CHECKPOINT_EVERY,
        "checkpoint": state["checkpoint"],
    }}


@router.get("/state")
def adaptive_state(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Read-only: letter strengths, a pending checkpoint, the next review session and trouble letters."""
    return {"data": _state(db, user)}


def _state(db: Session, user: User) -> dict:
    cards = _cards(db, user)
    mine = SignAttempt.learner_id == user.id

    visible = visible_lessons(user).with_only_columns(Lesson.id)
    total = db.scalar(select(func.count(Sign.id)).where(Sign.lesson_id.in_(visible))) or 0
    new_since = _new_since_checkpoint(db, user)
    due_checkpoint = leitner.checkpoint(cards, new_since)

    last = db.scalar(select(func.max(SignAttempt.review_session)).where(mine, SignAttempt.mode == MODE_REVIEW))
    session = leitner.first_due_session([c.box for c in cards], (last or 0) + 1) if cards else None
    due_review = leitner.review_set(cards, session) if session else []

    def card_out(c: leitner.Card) -> dict:
        return {"sign_id": c.sign_id, "gloss": c.gloss, "box": c.box, "strength": leitner.strength(c.box)}

    return {
        "letters": [{**card_out(c), "confused_with": c.confused_with} for c in cards],
        "new_since_checkpoint": new_since,
        "checkpoint": {"signs": [card_out(c) for c in due_checkpoint]} if due_checkpoint else None,
        "review": {"session": session, "signs": [card_out(c) for c in due_review]},
        "trouble": [c.gloss for c in leitner.trouble(cards)],
        "completed": len(cards),
        "mastered": sum(c.box >= leitner.MASTERED_BOX for c in cards),
        "total": total,
        "progress": leitner.mastery_percent([c.box for c in cards], total),
    }


def _cards(db: Session, user: User) -> list[leitner.Card]:
    """The learner's finished, visible letters with the stats the rules sort by."""
    visible = visible_lessons(user).with_only_columns(Lesson.id)
    mine = SignAttempt.learner_id == user.id
    stats = (
        select(
            SignAttempt.sign_id,
            func.max(case((SignAttempt.outcome == leitner.FAILED, SignAttempt.created_at))).label("last_failed_at"),
            func.avg(case((SignAttempt.accepted, SignAttempt.time_ms))).label("avg_time_ms"),
        )
        .where(mine)
        .group_by(SignAttempt.sign_id)
        .subquery()
    )
    rows = db.execute(
        select(Sign.id, Sign.gloss, LearnerSignProgress.box, stats.c.last_failed_at, stats.c.avg_time_ms)
        .join(LearnerSignProgress, LearnerSignProgress.sign_id == Sign.id)
        .outerjoin(stats, stats.c.sign_id == Sign.id)
        .where(LearnerSignProgress.learner_id == user.id,
               LearnerSignProgress.status == STATUS_MASTERED,
               Sign.lesson_id.in_(visible))
        .order_by(Sign.id)
    ).all()

    # Recent confusions per letter, newest first (a few dozen rows per learner at most).
    recent: dict[int, list[str | None]] = defaultdict(list)
    for sid, conf in db.execute(
        select(SignAttempt.sign_id, SignAttempt.confused_with).where(mine)
        .order_by(SignAttempt.created_at.desc(), SignAttempt.id.desc())
    ):
        recent[sid].append(conf)

    # Letters finished before boxes existed have no box yet: treat them as box 1.
    return [leitner.Card(sid, gloss, min(box or leitner.MIN_BOX, leitner.MASTERED_BOX), _aware(failed), avg, leitner.confused_with(recent[sid]))
            for sid, gloss, box, failed, avg in rows]


def _new_since_checkpoint(db: Session, user: User) -> int:
    """Letters learned (first Learn attempt) after the newest checkpoint attempt."""
    mine = SignAttempt.learner_id == user.id
    last_cp = _aware(db.scalar(select(func.max(SignAttempt.created_at)).where(mine, SignAttempt.mode == MODE_CHECKPOINT)))
    firsts = db.scalars(
        select(func.min(SignAttempt.created_at)).where(mine, SignAttempt.mode == MODE_LEARN).group_by(SignAttempt.sign_id)
    ).all()
    return sum(1 for t in firsts if last_cp is None or _aware(t) > last_cp)


def _aware(dt: datetime | str | None) -> datetime | None:
    # SQLite hands back aggregate timestamps as naive datetimes or strings; compare them as UTC.
    if isinstance(dt, str):
        dt = datetime.fromisoformat(dt)
    if dt is not None and dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt
