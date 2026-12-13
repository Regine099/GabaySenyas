"""Classes.

FSL Teachers create classes and deploy lesson packages to them. A teacher sees and changes only
their own classes; an admin sees every class. Signers join a class with its code and then see
the lessons deployed to it.
"""
from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from src.core.database import get_db
from src.core.errors import AppError
from src.core.security import require_role
from src.modules.adaptive.adaptive_service import MASTERED_BOX, mastery_percent
from src.modules.lessons.lessons_model import Lesson
from src.modules.progress.progress_model import STATUS_MASTERED, LearnerExamProgress, LearnerSignProgress, exam_out
from src.modules.users.users_model import ROLE_ADMIN, ROLE_LEARNER, ROLE_TEACHER, User

from .classes_model import Class, ClassLesson, ClassMember
from .classes_schema import ClassIn, JoinIn

router = APIRouter(prefix="/api/v1/classes", tags=["classes"])
_staff = require_role(ROLE_TEACHER, ROLE_ADMIN)
_signer = require_role(ROLE_LEARNER)


def _lessons_out(c: Class) -> list[dict]:
    return [
        {"id": d.lesson.id, "title": d.lesson.title, "signs_total": len(d.lesson.signs),
         "deployed_at": d.deployed_at.isoformat()}
        for d in c.deployments
    ]


def _class_out(c: Class) -> dict:
    """Teacher view: includes the join code and how many signers joined."""
    return {
        "id": c.id,
        "name": c.name,
        "description": c.description,
        "join_code": c.join_code,
        "members_total": len(c.members),
        "created_at": c.created_at.isoformat(),
        "lessons": _lessons_out(c),
    }


def _progress_out(sign_ids: set[int], boxes: dict[int, int | None]) -> dict:
    """Progress over a set of signs: how many are learned and mastered, and mastery_percent (by strength)."""
    learned = [boxes[i] for i in sign_ids if i in boxes]
    return {
        "signs_completed": len(learned),
        "signs_mastered": sum((b or 0) >= MASTERED_BOX for b in learned),
        "mastery": mastery_percent(learned, len(sign_ids)),
    }


def _joined_class_out(c: Class, boxes: dict[int, int | None]) -> dict:
    """Signer view: no join code or member count, plus their progress in each lesson and the whole class."""
    lessons = _lessons_out(c)
    for lesson_out, d in zip(lessons, c.deployments):
        lesson_out.update(_progress_out({s.id for s in d.lesson.signs}, boxes))
    all_ids = {s.id for d in c.deployments for s in d.lesson.signs}
    return {"id": c.id, "name": c.name, "description": c.description, "lessons": lessons,
            "mastery": _progress_out(all_ids, boxes)["mastery"]}


def _completed_boxes(db: Session, learner_ids: list[int]) -> dict[int, dict[int, int | None]]:
    """learner id -> {completed sign id: Leitner box (None if not placed yet)}."""
    out: dict[int, dict[int, int | None]] = {i: {} for i in learner_ids}
    for learner_id, sign_id, box in db.execute(
            select(LearnerSignProgress.learner_id, LearnerSignProgress.sign_id, LearnerSignProgress.box).where(
                LearnerSignProgress.learner_id.in_(learner_ids), LearnerSignProgress.status == STATUS_MASTERED)):
        out[learner_id][sign_id] = box
    return out


def _get_class(db: Session, class_id: int, user: User) -> Class:
    c = db.get(Class, class_id)
    # Another teacher's class looks the same as a missing one.
    if c is None or (user.role != ROLE_ADMIN and c.created_by != user.id):
        raise AppError(404, "NOT_FOUND", "Class not found.")
    return c


def _require_lesson(db: Session, lesson_id: int) -> None:
    if db.get(Lesson, lesson_id) is None:
        raise AppError(404, "NOT_FOUND", "Lesson not found.")


@router.get("")
def list_classes(db: Session = Depends(get_db), user: User = Depends(_staff)):
    query = select(Class).order_by(Class.created_at.desc(), Class.id.desc())
    if user.role != ROLE_ADMIN:
        query = query.where(Class.created_by == user.id)
    return {"data": [_class_out(c) for c in db.scalars(query).all()]}


@router.post("", status_code=status.HTTP_201_CREATED)
def create_class(body: ClassIn, db: Session = Depends(get_db), user: User = Depends(_staff)):
    if body.lesson_id is not None:
        _require_lesson(db, body.lesson_id)
    for _ in range(5):  # a join-code collision is very unlikely; retry with a fresh code if it happens
        c = Class(name=body.name, description=body.description, created_by=user.id)
        if body.lesson_id is not None:
            c.deployments.append(ClassLesson(lesson_id=body.lesson_id))
        db.add(c)
        try:
            db.commit()
            break
        except IntegrityError:
            db.rollback()
    else:
        raise AppError(503, "TRY_AGAIN", "Could not create the class. Please try again.")
    db.refresh(c)
    return {"data": _class_out(c)}


@router.get("/{class_id}/progress")
def class_progress(class_id: int, db: Session = Depends(get_db), user: User = Depends(_staff)):
    """Each signer in the class, with how many signs of each deployed lesson they completed and their
    practical exam for it."""
    c = _get_class(db, class_id, user)
    lessons = [(d.lesson, {s.id for s in d.lesson.signs}) for d in c.deployments]
    learner_ids = [m.learner_id for m in c.members]
    names = dict(db.execute(select(User.id, User.name).where(User.id.in_(learner_ids))).all())
    boxes = _completed_boxes(db, learner_ids)
    all_ids = set().union(*(ids for _, ids in lessons))
    exams = {(e.learner_id, e.lesson_id): e for e in db.scalars(select(LearnerExamProgress).where(
        LearnerExamProgress.learner_id.in_(learner_ids),
        LearnerExamProgress.lesson_id.in_([lesson.id for lesson, _ in lessons])))}

    students = []
    for m in sorted(c.members, key=lambda m: names.get(m.learner_id, "").lower()):
        mine = boxes[m.learner_id]
        per_lesson = [{"id": lesson.id, **_progress_out(sign_ids, mine),
                       "exam": exam_out(lesson.id, exams.get((m.learner_id, lesson.id)))}
                      for lesson, sign_ids in lessons]
        students.append({
            "id": m.learner_id,
            "name": names.get(m.learner_id, ""),
            "joined_at": m.joined_at.isoformat(),
            **_progress_out(all_ids, mine),
            "lessons": per_lesson,
        })
    return {"data": {
        "lessons": [{"id": lesson.id, "title": lesson.title, "signs_total": len(ids)} for lesson, ids in lessons],
        "signs_total": sum(len(ids) for _, ids in lessons),
        "students": students,
    }}


@router.put("/{class_id}/lessons/{lesson_id}")
def deploy_lesson(class_id: int, lesson_id: int, db: Session = Depends(get_db), user: User = Depends(_staff)):
    """Deploy a lesson package to a class. Deploying one that is already there is a no-op."""
    c = _get_class(db, class_id, user)
    _require_lesson(db, lesson_id)
    if not any(d.lesson_id == lesson_id for d in c.deployments):
        c.deployments.append(ClassLesson(lesson_id=lesson_id))
        try:
            db.commit()
        except IntegrityError:  # deployed by another request at the same moment
            db.rollback()
        db.refresh(c)
    return {"data": _class_out(c)}


@router.delete("/{class_id}")
def delete_class(class_id: int, db: Session = Depends(get_db), user: User = Depends(_staff)):
    """Delete a class with its deployments and memberships. Signers' sign progress is kept."""
    db.delete(_get_class(db, class_id, user))
    db.commit()
    return {"data": None}


@router.delete("/{class_id}/lessons/{lesson_id}")
def undeploy_lesson(class_id: int, lesson_id: int, db: Session = Depends(get_db), user: User = Depends(_staff)):
    c = _get_class(db, class_id, user)
    c.deployments[:] = [d for d in c.deployments if d.lesson_id != lesson_id]
    db.commit()
    db.refresh(c)
    return {"data": _class_out(c)}


@router.get("/joined")
def joined_classes(db: Session = Depends(get_db), user: User = Depends(_signer)):
    query = (
        select(Class)
        .join(ClassMember, ClassMember.class_id == Class.id)
        .where(ClassMember.learner_id == user.id)
        .order_by(ClassMember.joined_at)
    )
    boxes = _completed_boxes(db, [user.id])[user.id]
    return {"data": [_joined_class_out(c, boxes) for c in db.scalars(query).all()]}


@router.post("/join")
def join_class(body: JoinIn, db: Session = Depends(get_db), user: User = Depends(_signer)):
    """Join a class by its code. Joining a class you are already in is a no-op."""
    c = db.scalar(select(Class).where(Class.join_code == body.code))
    if c is None:
        raise AppError(404, "CLASS_CODE_NOT_FOUND", "No class has that code. Check it with your teacher.")
    if not any(m.learner_id == user.id for m in c.members):
        c.members.append(ClassMember(learner_id=user.id))
        try:
            db.commit()
        except IntegrityError:  # joined by another request at the same moment
            db.rollback()
        db.refresh(c)
    return {"data": _joined_class_out(c, _completed_boxes(db, [user.id])[user.id])}
