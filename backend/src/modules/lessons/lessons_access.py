"""Which lessons a user may open.

Every signer follows the same fixed course: lessons in `order_index` order. The first lesson is
open from the start; each next one unlocks once the practical exam of the lesson before it has
been finished at least once. Admins can open every lesson.
"""
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.errors import AppError
from src.modules.progress.progress_model import LearnerExamProgress
from src.modules.users.users_model import ROLE_ADMIN, User

from .lessons_model import Lesson, Sign


def ordered_lessons(db: Session) -> list[Lesson]:
    return list(db.scalars(select(Lesson).order_by(Lesson.order_index, Lesson.id)))


def unlocked_lesson_ids(db: Session, user: User, lessons: list[Lesson] | None = None) -> list[int]:
    """Ids of the lessons this user can open, in course order."""
    lessons = ordered_lessons(db) if lessons is None else lessons
    if user.role == ROLE_ADMIN:
        return [l.id for l in lessons]
    finished = set(db.scalars(select(LearnerExamProgress.lesson_id).where(
        LearnerExamProgress.learner_id == user.id, LearnerExamProgress.attempts_count > 0)))
    out = []
    for lesson in lessons:
        out.append(lesson.id)
        if lesson.id not in finished:  # everything after this lesson stays locked
            break
    return out


def require_unlocked_lesson(db: Session, user: User, lesson_id: int) -> None:
    """404 if the lesson doesn't exist, 403 LESSON_LOCKED if it isn't unlocked yet."""
    if db.get(Lesson, lesson_id) is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found.")
    if lesson_id not in unlocked_lesson_ids(db, user):
        raise AppError(403, "LESSON_LOCKED", "Finish the previous lesson's exam to unlock this lesson.")


def require_unlocked_sign(db: Session, user: User, sign_id: int) -> None:
    """404 if the sign doesn't exist, 403 LESSON_LOCKED if its lesson isn't unlocked yet."""
    lesson_id = db.scalar(select(Sign.lesson_id).where(Sign.id == sign_id))
    if lesson_id is None:
        raise AppError(404, "NOT_FOUND", "Sign not found.")
    require_unlocked_lesson(db, user, lesson_id)
