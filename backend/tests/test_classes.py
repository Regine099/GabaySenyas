import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from src.core.database import Base, get_db
from src.core.security import create_access_token, hash_password
from src.modules.lessons.lessons_model import Lesson, Sign
from src.modules.users.users_model import User


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)
    with TestSession() as db:
        lesson = Lesson(title="FSL Alphabet", description="A to Z", order_index=1)
        lesson.signs = [Sign(gloss=g, meaning_en=f"Letter {g}", motion_type="static", order_index=i) for i, g in enumerate("AB")]
        db.add(lesson)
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


def headers(client, role, name=None):
    name = name or role
    with client.session_factory() as db:
        user = User(name=name, email=f"{name}@example.com", password_hash=hash_password("x" * 8), role=role)
        db.add(user)
        db.commit()
        return {"Authorization": f"Bearer {create_access_token(user)}"}


URL = "/api/v1/classes"


def test_signers_are_forbidden(client):
    h = headers(client, "learner")
    assert client.get(URL, headers=h).status_code == 403
    assert client.post(URL, json={"name": "X"}, headers=h).status_code == 403
    assert client.put(f"{URL}/1/lessons/1", headers=h).status_code == 403


def test_requires_sign_in(client):
    assert client.get(URL).status_code == 401


def test_create_class_and_deploy_lesson_package(client):
    h = headers(client, "teacher")
    r = client.post(URL, json={"name": "  Section A  ", "description": "Morning class"}, headers=h)
    assert r.status_code == 201
    created = r.json()["data"]
    assert created["name"] == "Section A" and created["lessons"] == []

    r = client.put(f"{URL}/{created['id']}/lessons/1", headers=h)
    assert r.status_code == 200
    assert [(l["title"], l["signs_total"]) for l in r.json()["data"]["lessons"]] == [("FSL Alphabet", 2)]

    # Deploying again is a no-op.
    assert len(client.put(f"{URL}/{created['id']}/lessons/1", headers=h).json()["data"]["lessons"]) == 1

    listed = client.get(URL, headers=h).json()["data"]
    assert [c["name"] for c in listed] == ["Section A"] and len(listed[0]["lessons"]) == 1

    r = client.delete(f"{URL}/{created['id']}/lessons/1", headers=h)
    assert r.status_code == 200 and r.json()["data"]["lessons"] == []


def test_validation_and_not_found(client):
    h = headers(client, "teacher")
    assert client.post(URL, json={"name": "   "}, headers=h).status_code == 422
    assert client.put(f"{URL}/99/lessons/1", headers=h).status_code == 404
    class_id = client.post(URL, json={"name": "A"}, headers=h).json()["data"]["id"]
    assert client.put(f"{URL}/{class_id}/lessons/99", headers=h).status_code == 404


def test_teachers_only_see_and_change_their_own_classes(client):
    ana, ben = headers(client, "teacher", "ana"), headers(client, "teacher", "ben")
    class_id = client.post(URL, json={"name": "Ana's class"}, headers=ana).json()["data"]["id"]

    assert client.get(URL, headers=ben).json()["data"] == []
    assert client.put(f"{URL}/{class_id}/lessons/1", headers=ben).status_code == 404
    assert client.delete(f"{URL}/{class_id}/lessons/1", headers=ben).status_code == 404

    # Admins see and manage every class.
    admin = headers(client, "admin")
    assert [c["id"] for c in client.get(URL, headers=admin).json()["data"]] == [class_id]
    assert client.put(f"{URL}/{class_id}/lessons/1", headers=admin).status_code == 200


def test_create_class_with_lesson_from_dropdown(client):
    h = headers(client, "teacher")
    r = client.post(URL, json={"name": "Section B", "lesson_id": 1}, headers=h)
    assert r.status_code == 201
    data = r.json()["data"]
    assert [l["id"] for l in data["lessons"]] == [1]
    assert len(data["join_code"]) == 6 and data["members_total"] == 0
    assert client.post(URL, json={"name": "X", "lesson_id": 99}, headers=h).status_code == 404


def test_signer_joins_with_code_and_then_sees_lessons(client):
    teacher = headers(client, "teacher")
    code = client.post(URL, json={"name": "Section A", "lesson_id": 1}, headers=teacher).json()["data"]["join_code"]
    signer = headers(client, "learner")

    assert client.get("/api/v1/lessons", headers=signer).json()["data"] == []
    assert client.get(f"{URL}/joined", headers=signer).json()["data"] == []

    assert client.post(f"{URL}/join", json={"code": "nope99"}, headers=signer).status_code == 404
    r = client.post(f"{URL}/join", json={"code": f"  {code.lower()} "}, headers=signer)
    assert r.status_code == 200
    assert "join_code" not in r.json()["data"]  # signers don't get the code to share
    client.post(f"{URL}/join", json={"code": code}, headers=signer)  # joining twice is a no-op

    assert [c["name"] for c in client.get(f"{URL}/joined", headers=signer).json()["data"]] == ["Section A"]
    assert [l["id"] for l in client.get("/api/v1/lessons", headers=signer).json()["data"]] == [1]
    assert client.get(URL, headers=teacher).json()["data"][0]["members_total"] == 1


def test_only_signers_join(client):
    teacher = headers(client, "teacher")
    code = client.post(URL, json={"name": "A"}, headers=teacher).json()["data"]["join_code"]
    assert client.post(f"{URL}/join", json={"code": code}, headers=teacher).status_code == 403
    assert client.get(f"{URL}/joined", headers=teacher).status_code == 403


def test_joined_classes_report_progress_per_lesson(client):
    teacher = headers(client, "teacher")
    code = client.post(URL, json={"name": "Section A", "lesson_id": 1}, headers=teacher).json()["data"]["join_code"]
    signer = headers(client, "learner")
    assert client.post(f"{URL}/join", json={"code": code}, headers=signer).json()["data"]["lessons"][0]["signs_completed"] == 0
    with client.session_factory() as db:
        a = db.scalar(select(Sign.id).where(Sign.gloss == "A"))
    client.post(f"/api/v1/progress/me/signs/{a}/complete", headers=signer)
    lesson = client.get(f"{URL}/joined", headers=signer).json()["data"][0]["lessons"][0]
    assert (lesson["signs_completed"], lesson["signs_total"]) == (1, 2)
    assert lesson["mastery"] == 17 and lesson["signs_mastered"] == 0


def test_delete_class(client):
    teacher, other, signer = headers(client, "teacher"), headers(client, "teacher", "t2"), headers(client, "learner")
    created = client.post(URL, json={"name": "A", "lesson_id": 1}, headers=teacher).json()["data"]
    client.post(f"{URL}/join", json={"code": created["join_code"]}, headers=signer)

    # Only the owner (or an admin) can delete; signers are forbidden.
    assert client.delete(f"{URL}/{created['id']}", headers=signer).status_code == 403
    assert client.delete(f"{URL}/{created['id']}", headers=other).status_code == 404

    assert client.delete(f"{URL}/{created['id']}", headers=teacher).status_code == 200
    assert client.get(URL, headers=teacher).json()["data"] == []
    # The signer leaves the class with it and loses access to its lessons.
    assert client.get(f"{URL}/joined", headers=signer).json()["data"] == []
    assert client.get("/api/v1/lessons", headers=signer).json()["data"] == []
    assert client.delete(f"{URL}/{created['id']}", headers=teacher).status_code == 404


def test_teacher_sees_student_progress(client):
    teacher, other, signer = headers(client, "teacher"), headers(client, "teacher", "t2"), headers(client, "learner")
    created = client.post(URL, json={"name": "A", "lesson_id": 1}, headers=teacher).json()["data"]
    client.post(f"{URL}/join", json={"code": created["join_code"]}, headers=signer)
    sign_id = client.get("/api/v1/lessons/1", headers=signer).json()["data"]["signs"][0]["id"]
    client.post(f"/api/v1/progress/me/signs/{sign_id}/complete", headers=signer)

    r = client.get(f"{URL}/{created['id']}/progress", headers=teacher)
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["signs_total"] == 2 and [l["title"] for l in data["lessons"]] == ["FSL Alphabet"]
    [student] = data["students"]
    assert student["name"] == "learner" and student["signs_completed"] == 1
    [lesson] = student["lessons"]
    assert lesson["id"] == 1 and lesson["signs_completed"] == 1
    # Progress by strength: 1 of 2 signs learned without a box yet (counts as Weak) = 1/(3*2).
    assert (student["mastery"], student["signs_mastered"], lesson["mastery"]) == (17, 0, 17)
    assert lesson["exam"]["best_passed"] is None and lesson["exam"]["results"] == []

    # Once the signer finishes the practical exam, the teacher sees the result.
    for sign in client.get("/api/v1/lessons/1", headers=signer).json()["data"]["signs"]:
        client.post(f"/api/v1/progress/me/signs/{sign['id']}/complete", headers=signer)
    client.put("/api/v1/progress/me/exams/1", json={"total_words": 2, "results": ["passed", "skipped"]}, headers=signer)
    [student] = client.get(f"{URL}/{created['id']}/progress", headers=teacher).json()["data"]["students"]
    exam = student["lessons"][0]["exam"]
    assert exam["best_passed"] == 1 and exam["total_words"] == 2 and exam["attempts_count"] == 1

    # Other teachers and signers can't read it.
    assert client.get(f"{URL}/{created['id']}/progress", headers=other).status_code == 404
    assert client.get(f"{URL}/{created['id']}/progress", headers=signer).status_code == 403
