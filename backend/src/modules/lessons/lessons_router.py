from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.errors import AppError
from src.core.security import get_current_user
from src.modules.classes.classes_access import visible_lessons
from src.modules.users.users_model import User

from .lessons_model import Lesson

router = APIRouter(prefix="/api/v1", tags=["lessons"])


def _sign_out(s):
    return {
        "id": s.id, "gloss": s.gloss, "meaning_en": s.meaning_en, "motion_type": s.motion_type,
        "demo_media_url": s.demo_media_url, "tip": s.tip, "order_index": s.order_index,
        "steps": [st.instruction for st in s.steps],
    }


@router.get("/lessons")
def list_lessons(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    lessons = db.scalars(visible_lessons(user).order_by(Lesson.order_index)).all()
    return {"data": [
        {"id": l.id, "title": l.title, "description": l.description,
         "difficulty_level": l.difficulty_level, "signs_total": len(l.signs)}
        for l in lessons
    ]}


@router.get("/lessons/{lesson_id}")
def get_lesson(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # A lesson outside the signer's classes looks the same as a missing one.
    lesson = db.scalar(visible_lessons(user).where(Lesson.id == lesson_id))
    if lesson is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found.")
    return {"data": {"id": lesson.id, "title": lesson.title, "signs": [_sign_out(s) for s in lesson.signs]}}