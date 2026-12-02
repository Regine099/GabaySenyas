"""Which lessons a user may open.

Signers see only lessons deployed to classes they joined. FSL Teachers and admins see every
lesson, since they build classes from them.
"""
from sqlalchemy import Select, select

from src.modules.lessons.lessons_model import Lesson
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
