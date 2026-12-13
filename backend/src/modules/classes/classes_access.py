"""Which lessons a user may open.

Signers see only lessons deployed to classes they joined. FSL Teachers and admins see every
lesson, since they build classes from them.
"""
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from src.core.errors import AppError
from src.modules.lessons.lessons_model import Lesson, Sign
from src.modules.users.users_model import ROLE_LEARNER, User

from .classes_model import ClassLesson, ClassMember


def visible_lessons(user: User) -> Select[tuple[Lesson]]:
    query = select(Lesson)
    if user.role == ROLE_LEARNER:
        joined = (
            select(ClassLesson.lesson_id)
            .join(ClassMember, ClassMember.class_id == ClassLesson.class_id)
            .where(ClassMember.learner_id == user.id)
        )
        query = query.where(Lesson.id.in_(joined))
    return query


def require_visible_sign(db: Session, user: User, sign_id: int) -> None:
    """404 unless the sign belongs to a lesson this user can open."""
    visible = visible_lessons(user).with_only_columns(Lesson.id)
    if db.scalar(select(Sign.id).where(Sign.id == sign_id, Sign.lesson_id.in_(visible))) is None:
        raise AppError(404, "NOT_FOUND", "Sign not found.")
