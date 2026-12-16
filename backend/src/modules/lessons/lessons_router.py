from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.security import get_current_user
from src.modules.adaptive.adaptive_service import MASTERED_BOX, mastery_percent
from src.modules.progress.progress_model import STATUS_MASTERED, LearnerSignProgress
from src.modules.users.users_model import User

from .lessons_access import ordered_lessons, require_unlocked_lesson, unlocked_lesson_ids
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
    """The fixed course, in order. Locked lessons are listed too so the course can show what comes next."""
    lessons = ordered_lessons(db)
    unlocked = set(unlocked_lesson_ids(db, user, lessons))
    # Learned sign id -> Leitner box (None until the first Learn attempt places it).
    boxes = dict(db.execute(select(LearnerSignProgress.sign_id, LearnerSignProgress.box).where(
        LearnerSignProgress.learner_id == user.id, LearnerSignProgress.status == STATUS_MASTERED)).all())
    out = []
    for l in lessons:
        learned = [boxes[s.id] for s in l.signs if s.id in boxes]
        out.append({
            "id": l.id, "title": l.title, "description": l.description, "difficulty_level": l.difficulty_level,
            "signs_total": len(l.signs), "locked": l.id not in unlocked,
            "signs_completed": len(learned),
            "signs_mastered": sum((b or 0) >= MASTERED_BOX for b in learned),
            "mastery": mastery_percent(learned, len(l.signs)),
        })
    return {"data": out}


@router.get("/lessons/{lesson_id}")
def get_lesson(lesson_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_unlocked_lesson(db, user, lesson_id)
    lesson = db.get(Lesson, lesson_id)
    return {"data": {"id": lesson.id, "title": lesson.title, "signs": [_sign_out(s) for s in lesson.signs]}}