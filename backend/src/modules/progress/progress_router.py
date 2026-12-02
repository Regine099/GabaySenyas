from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import func, select
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.errors import AppError
from src.core.security import get_current_user
from src.modules.classes.classes_access import visible_lessons
from src.modules.lessons.lessons_model import Lesson, Sign
from src.modules.users.users_model import User

from .progress_model import STATUS_MASTERED, LearnerExamProgress, LearnerSignProgress, exam_out

router = APIRouter(prefix="/api/v1", tags=["progress"])


@router.get("/progress/me")
def my_progress(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.execute(
        select(LearnerSignProgress, Sign.gloss)
        .join(Sign, Sign.id == LearnerSignProgress.sign_id)
        .where(LearnerSignProgress.learner_id == user.id)
    ).all()
    return {"data": [
        {"sign_id": p.sign_id, "gloss": gloss, "status": p.status,
         "completed_at": p.completed_at.isoformat() if p.completed_at else None}
        for p, gloss in rows
    ]}


# Temporary: practice mode marks a sign complete on the client. Replace with
# POST /signs/{id}/attempts (server-side scoring) when that endpoint exists.
@router.post("/progress/me/signs/{sign_id}/complete")
def complete_sign(sign_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Only signs in lessons this user can open (for signers: lessons deployed to a class they joined).
    visible = visible_lessons(user).with_only_columns(Lesson.id)
    if db.scalar(select(Sign.id).where(Sign.id == sign_id, Sign.lesson_id.in_(visible))) is None:
        raise AppError(404, "NOT_FOUND", "Sign not found.")
    p = db.scalar(select(LearnerSignProgress).where(
        LearnerSignProgress.learner_id == user.id, LearnerSignProgress.sign_id == sign_id))
    if p is None:
        p = LearnerSignProgress(learner_id=user.id, sign_id=sign_id)
        db.add(p)
    if p.status != STATUS_MASTERED:
        p.status = STATUS_MASTERED
        p.completed_at = datetime.now(timezone.utc)
    db.commit()
    return {"data": {"sign_id": sign_id, "status": p.status}}




class ExamProgressIn(BaseModel):
    """The attempt in progress: one result per word finished so far. An empty list starts a retake."""
    total_words: int = Field(ge=1, le=50)
    results: list[Literal["passed", "skipped"]] = Field(max_length=50)

    @model_validator(mode="after")
    def _fits(self):
        if len(self.results) > self.total_words:
            raise ValueError("results: more results than words")
        return self


def _visible_lesson_or_404(db: Session, user: User, lesson_id: int) -> None:
    visible = visible_lessons(user).with_only_columns(Lesson.id)
    if db.scalar(select(Lesson.id).where(Lesson.id == lesson_id, Lesson.id.in_(visible))) is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found.")


def _get_exam(db: Session, user: User, lesson_id: int) -> LearnerExamProgress | None:
    return db.scalar(select(LearnerExamProgress).where(
        LearnerExamProgress.learner_id == user.id, LearnerExamProgress.lesson_id == lesson_id))


@router.get("/progress/me/exams/{lesson_id}")
def my_exam_progress(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _visible_lesson_or_404(db, user, lesson_id)
    return {"data": exam_out(lesson_id, _get_exam(db, user, lesson_id))}


@router.put("/progress/me/exams/{lesson_id}")
def save_exam_progress(lesson_id: int, body: ExamProgressIn, db: Session = Depends(get_db),
                       user: User = Depends(get_current_user)):
    _visible_lesson_or_404(db, user, lesson_id)
    # The exam unlocks only once every sign of the lesson is complete.
    signs_total = db.scalar(select(func.count()).select_from(Sign).where(Sign.lesson_id == lesson_id))
    mastered = db.scalar(
        select(func.count()).select_from(LearnerSignProgress)
        .join(Sign, Sign.id == LearnerSignProgress.sign_id)
        .where(LearnerSignProgress.learner_id == user.id, Sign.lesson_id == lesson_id,
               LearnerSignProgress.status == STATUS_MASTERED))
    if mastered < signs_total:
        raise AppError(403, "EXAM_LOCKED", "Finish every sign in this lesson to unlock the exam.")

    e = _get_exam(db, user, lesson_id)
    if e is None:
        e = LearnerExamProgress(learner_id=user.id, lesson_id=lesson_id, results=[], total_words=body.total_words)
        db.add(e)
    was_finished = bool(e.results) and e.finished
    e.results = list(body.results)
    e.total_words = body.total_words
    # Count an attempt once, when it goes from unfinished to finished (saving it again changes nothing).
    if e.finished and not was_finished:
        passed = e.results.count("passed")
        e.attempts_count = (e.attempts_count or 0) + 1
        e.best_passed = passed if e.best_passed is None else max(e.best_passed, passed)
        e.last_finished_at = datetime.now(timezone.utc)
    db.commit()
    return {"data": exam_out(lesson_id, e)}
