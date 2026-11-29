from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.errors import AppError
from src.core.security import get_current_user
from src.modules.lessons.lessons_model import Sign
from src.modules.users.users_model import User

from .progress_model import STATUS_MASTERED, LearnerSignProgress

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
    if db.get(Sign, sign_id) is None:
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


