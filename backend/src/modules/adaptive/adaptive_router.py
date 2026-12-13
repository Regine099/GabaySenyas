"""Adaptive learning endpoints: record an attempt (and get the system's decision back), and read the
learner's adaptive state (letter strengths, sections and the quiz that is due, the next review session)."""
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
from .adaptive_model import MODE_LEARN, MODE_QUIZ, MODE_REVIEW, SignAttempt

router = APIRouter(prefix="/api/v1/adaptive", tags=["adaptive"])


class AttemptIn(BaseModel):
    sign_id: int
    mode: Literal["learn", "review", "quiz"]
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
        # Every later attempt moves it (letters finished before boxes existed count as box 1). Only a sign
        # from memory (quiz or review) can make it Mastered, not practising again with the guide in Learn.
        p.box = leitner.next_box(box_before or leitner.MIN_BOX, outcome, can_master=body.mode != MODE_LEARN)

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
        "sections": state["sections"],
        "quiz": state["quiz"],
    }}


@router.get("/state")
def adaptive_state(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Read-only: letter strengths, sections and the quiz due, the next review session and trouble letters."""
    return {"data": _state(db, user)}


def _card_out(c: leitner.Card) -> dict:
    return {"sign_id": c.sign_id, "gloss": c.gloss, "box": c.box, "strength": leitner.strength(c.box)}


def _state(db: Session, user: User) -> dict:
    cards = _cards(db, user)
    mine = SignAttempt.learner_id == user.id

    course = _course(db, user)
    total = sum(len(s) for s in course)
    sections, quiz = _sections_and_quiz(db, user, course, cards)

    last = db.scalar(select(func.max(SignAttempt.review_session)).where(mine, SignAttempt.mode == MODE_REVIEW))
    session = leitner.first_due_session([c.box for c in cards], (last or 0) + 1) if cards else None
    due_review = leitner.review_set(cards, session) if session else []

    return {
        "letters": [{**_card_out(c), "confused_with": c.confused_with} for c in cards],
        "sections": sections,
        "quiz": quiz,
        "review": {"session": session, "signs": [_card_out(c) for c in due_review]},
        "trouble": [c.gloss for c in leitner.trouble(cards)],
        "completed": len(cards),
        "mastered": sum(c.box >= leitner.MASTERED_BOX for c in cards),
        "total": total,
        "progress": leitner.mastery_percent([c.box for c in cards], total),
    }


def _course(db: Session, user: User) -> list[list[tuple[int, str]]]:
    """The learner's visible signs as (id, gloss), in course order, split into sections within each lesson."""
    lesson_ids = db.scalars(visible_lessons(user).with_only_columns(Lesson.id).order_by(Lesson.order_index, Lesson.id)).all()
    by_lesson: dict[int, list[tuple[int, str]]] = {i: [] for i in lesson_ids}
    for lesson_id, sign_id, gloss in db.execute(
        select(Sign.lesson_id, Sign.id, Sign.gloss).where(Sign.lesson_id.in_(lesson_ids)).order_by(Sign.order_index, Sign.id)
    ):
        by_lesson[lesson_id].append((sign_id, gloss))
    return [section for signs in by_lesson.values() for section in leitner.sections(signs)]


def _sections_and_quiz(db: Session, user: User, course: list[list[tuple[int, str]]],
                       cards: list[leitner.Card]) -> tuple[list[dict], dict | None]:
    """Each section and whether its quiz is passed, plus the quiz that is due: the first section whose
    letters are all learned but not passed yet."""
    correct = dict(db.execute(
        select(SignAttempt.sign_id, func.count()).where(
            SignAttempt.learner_id == user.id, SignAttempt.mode == MODE_QUIZ, SignAttempt.accepted)
        .group_by(SignAttempt.sign_id)
    ).all())
    by_id = {c.sign_id: c for c in cards}
    out, quiz, earlier = [], None, []
    for i, section in enumerate(course):
        passed = all(correct.get(sid, 0) >= leitner.QUIZ_PASS for sid, _ in section)
        out.append({"glosses": [g for _, g in section], "passed": passed})
        if quiz is None and not passed and all(sid in by_id for sid, _ in section):
            signs = [{**_card_out(by_id[sid]), "needed": leitner.QUIZ_PASS - correct.get(sid, 0)}
                     for sid, _ in section if correct.get(sid, 0) < leitner.QUIZ_PASS]
            extras = [{**_card_out(c), "needed": 1} for c in leitner.quiz_extras(earlier)]
            quiz = {"section": i, "signs": signs + extras}
        earlier += [by_id[sid] for sid, _ in section if sid in by_id]
    return out, quiz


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


def _aware(dt: datetime | str | None) -> datetime | None:
    # SQLite hands back aggregate timestamps as naive datetimes or strings; compare them as UTC.
    if isinstance(dt, str):
        dt = datetime.fromisoformat(dt)
    if dt is not None and dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt
