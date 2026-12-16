import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from src.core.database import Base, get_db
from src.modules.lessons.lessons_model import Lesson, Sign, SignStep
from src.modules.progress.progress_model import LearnerExamProgress, LearnerSignProgress


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

    # Small lesson: three signs, inserted out of order to check ordering.
    with TestSession() as db:
        lesson = Lesson(title="FSL Alphabet", description="A to Z", order_index=1)
        for gloss, order in (("C", 3), ("A", 1), ("B", 2)):
            sign = Sign(lesson=lesson, gloss=gloss, meaning_en=f"Letter {gloss}", motion_type="static", order_index=order)
            sign.steps = [SignStep(step_number=2, instruction=f"{gloss} second"), SignStep(step_number=1, instruction=f"{gloss} first")]
            db.add(sign)
        # Second lesson of the fixed course: locked until the first lesson's exam is finished.
        db.add(Lesson(title="FSL Greetings", description="Common greetings", order_index=2,
                      signs=[Sign(gloss="HELLO", meaning_en="Hello", motion_type="dynamic", order_index=1)]))
        db.commit()

    def override_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_db
    c = TestClient(app)
    c.session_factory = TestSession
    yield c
    app.dependency_overrides.clear()


def auth(client, email="ana@example.com"):
    r = client.post("/api/v1/auth/register", json={"name": "Ana", "email": email, "password": "secret-pass-1"})
    return {"Authorization": f"Bearer {r.json()['data']['access_token']}"}


def sign_id(client, gloss):
    with client.session_factory() as db:
        return db.scalar(select(Sign.id).where(Sign.gloss == gloss))


def test_lessons_require_sign_in(client):
    assert client.get("/api/v1/lessons").status_code == 401
    assert client.get("/api/v1/lessons/1").status_code == 401
    assert client.get("/api/v1/progress/me").status_code == 401


def test_list_lessons(client):
    r = client.get("/api/v1/lessons", headers=auth(client))
    assert r.status_code == 200
    assert r.json()["data"] == [
        {"id": 1, "title": "FSL Alphabet", "description": "A to Z", "difficulty_level": 1, "signs_total": 3,
         "locked": False, "signs_completed": 0, "signs_mastered": 0, "mastery": 0},
        {"id": 2, "title": "FSL Greetings", "description": "Common greetings", "difficulty_level": 1, "signs_total": 1,
         "locked": True, "signs_completed": 0, "signs_mastered": 0, "mastery": 0},
    ]


def test_lesson_detail_orders_signs_and_steps(client):
    r = client.get("/api/v1/lessons/1", headers=auth(client))
    assert r.status_code == 200
    signs = r.json()["data"]["signs"]
    assert [s["gloss"] for s in signs] == ["A", "B", "C"]
    assert signs[0]["steps"] == ["A first", "A second"]


def test_unknown_lesson_is_404(client):
    r = client.get("/api/v1/lessons/999", headers=auth(client))
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "NOT_FOUND"


def test_complete_sign_and_read_progress(client):
    headers = auth(client)
    a = sign_id(client, "A")
    assert client.get("/api/v1/progress/me", headers=headers).json()["data"] == []

    r = client.post(f"/api/v1/progress/me/signs/{a}/complete", headers=headers)
    assert r.status_code == 200
    assert r.json()["data"] == {"sign_id": a, "status": "mastered"}

    rows = client.get("/api/v1/progress/me", headers=headers).json()["data"]
    assert len(rows) == 1
    assert rows[0]["gloss"] == "A"
    assert rows[0]["status"] == "mastered"
    assert rows[0]["completed_at"]


def test_completing_twice_keeps_one_row(client):
    headers = auth(client)
    a = sign_id(client, "A")
    client.post(f"/api/v1/progress/me/signs/{a}/complete", headers=headers)
    client.post(f"/api/v1/progress/me/signs/{a}/complete", headers=headers)
    with client.session_factory() as db:
        assert db.scalar(select(func.count()).select_from(LearnerSignProgress)) == 1


def test_complete_unknown_sign_is_404(client):
    r = client.post("/api/v1/progress/me/signs/999/complete", headers=auth(client))
    assert r.status_code == 404


def test_progress_is_private_to_each_user(client):
    ana = auth(client, "ana@example.com")
    ben = auth(client, "ben@example.com")
    client.post(f"/api/v1/progress/me/signs/{sign_id(client, 'A')}/complete", headers=ana)
    assert client.get("/api/v1/progress/me", headers=ben).json()["data"] == []


def test_next_lesson_is_locked_until_previous_exam_is_finished(client):
    headers = auth(client)
    hello = sign_id(client, "HELLO")
    r = client.get("/api/v1/lessons/2", headers=headers)
    assert r.status_code == 403 and r.json()["error"]["code"] == "LESSON_LOCKED"
    assert client.post(f"/api/v1/progress/me/signs/{hello}/complete", headers=headers).status_code == 403
    assert client.get("/api/v1/progress/me/exams/2", headers=headers).status_code == 403

    complete_all(client, headers)
    client.put("/api/v1/progress/me/exams/1", json={"total_words": 1, "results": ["skipped"]}, headers=headers)
    assert [l["locked"] for l in client.get("/api/v1/lessons", headers=headers).json()["data"]] == [False, False]
    assert client.get("/api/v1/lessons/2", headers=headers).status_code == 200
    assert client.post(f"/api/v1/progress/me/signs/{hello}/complete", headers=headers).status_code == 200


def complete_all(client, headers):
    for g in ("A", "B", "C"):
        client.post(f"/api/v1/progress/me/signs/{sign_id(client, g)}/complete", headers=headers)


def test_exam_is_locked_until_every_sign_is_complete(client):
    headers = auth(client)
    client.post(f"/api/v1/progress/me/signs/{sign_id(client, 'A')}/complete", headers=headers)
    r = client.put("/api/v1/progress/me/exams/1", json={"total_words": 2, "results": []}, headers=headers)
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "EXAM_LOCKED"


def test_exam_progress_saves_resumes_and_keeps_best(client):
    headers = auth(client)
    complete_all(client, headers)
    empty = client.get("/api/v1/progress/me/exams/1", headers=headers).json()["data"]
    assert empty["results"] == [] and empty["attempts_count"] == 0 and empty["best_passed"] is None

    put = lambda results: client.put(
        "/api/v1/progress/me/exams/1", json={"total_words": 2, "results": results}, headers=headers)
    assert put(["passed"]).status_code == 200
    saved = client.get("/api/v1/progress/me/exams/1", headers=headers).json()["data"]
    assert saved["results"] == ["passed"] and saved["attempts_count"] == 0

    put(["passed", "passed"])
    put(["passed", "passed"])  # saving a finished attempt again does not count twice
    data = client.get("/api/v1/progress/me/exams/1", headers=headers).json()["data"]
    assert data["attempts_count"] == 1 and data["best_passed"] == 2 and data["last_finished_at"]

    put([])  # retake
    data = put(["skipped", "skipped"]).json()["data"]
    assert data["attempts_count"] == 2 and data["best_passed"] == 2
    with client.session_factory() as db:
        assert db.scalar(select(func.count()).select_from(LearnerExamProgress)) == 1


def test_exam_rejects_bad_results(client):
    headers = auth(client)
    complete_all(client, headers)
    r = client.put("/api/v1/progress/me/exams/1", json={"total_words": 1, "results": ["passed", "passed"]}, headers=headers)
    assert r.status_code == 422
    r = client.put("/api/v1/progress/me/exams/1", json={"total_words": 2, "results": ["maybe"]}, headers=headers)
    assert r.status_code == 422
