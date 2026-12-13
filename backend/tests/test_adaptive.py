from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from src.core.database import Base, get_db
from src.modules.adaptive import adaptive_service as L
from src.modules.adaptive.adaptive_model import SignAttempt
from src.modules.adaptive.adaptive_model import upgrade_schema as upgrade_attempts
from src.modules.classes.classes_model import Class, ClassLesson
from src.modules.lessons.lessons_model import Lesson, Sign
from src.modules.progress.progress_model import LearnerSignProgress, upgrade_schema

GLOSSES = [chr(c) for c in range(ord("A"), ord("L") + 1)]  # 12 letters, more than one review set


# ---- rules (pure functions) ----

def test_placement_is_learning_or_weak_never_mastered():
    assert L.place(L.EASY) == 2
    assert L.place(L.STRUGGLED) == 1


def test_classify_by_time_from_lock_on_and_box_moves():
    assert L.classify(True, L.EASY_MS) == L.EASY
    assert L.classify(True, L.EASY_MS + 1) == L.STRUGGLED
    assert L.classify(False, 1000) == L.FAILED
    assert L.next_box(1, L.EASY) == 2
    assert L.next_box(2, L.EASY) == 3
    assert L.next_box(3, L.EASY) == 3
    assert L.next_box(2, L.STRUGGLED) == 2
    assert L.next_box(3, L.FAILED) == 1


def test_hint_caps_a_quick_sign_at_struggled():
    assert L.classify(True, 1000, hint_used=True) == L.STRUGGLED
    assert L.classify(False, 1000, hint_used=True) == L.FAILED


def test_hint_is_saved_and_keeps_the_box(client):
    h = auth(client)
    learn(client, h, "A", time_ms=3000)  # box 2
    data = attempt(client, h, "A", mode="quiz", time_ms=1000, hint_used=True).json()["data"]
    assert (data["outcome"], data["box"]) == ("struggled", 2)
    with client.session_factory() as db:
        assert db.scalar(select(SignAttempt.hint_used).where(SignAttempt.mode == "quiz")) is True


def test_strength_labels():
    assert [L.strength(b) for b in (None, 1, 2, 3)] == [None, "weak", "learning", "mastered"]


def test_confused_with_uses_recent_attempts():
    assert L.confused_with([None, "N", "N", "S"]) == "N"
    assert L.confused_with([None, None]) is None
    assert L.confused_with([None] * L.CONFUSION_WINDOW + ["N"]) is None  # too old


def test_sections_are_groups_of_five_and_a_short_leftover_joins_the_last():
    alphabet = [chr(c) for c in range(ord("A"), ord("Z") + 1)]
    groups = L.sections(alphabet)
    assert ["".join(g) for g in groups] == ["ABCDE", "FGHIJ", "KLMNO", "PQRST", "UVWXYZ"]
    assert ["".join(g) for g in L.sections(list("ABCDEFGH"))] == ["ABCDE", "FGH"]  # 3 left: own section
    assert L.sections(list("ABC")) == [list("ABC")]
    assert L.sections([]) == []


def test_learn_practice_cannot_master_but_keeps_mastered():
    assert L.next_box(2, L.EASY, can_master=False) == 2
    assert L.next_box(1, L.EASY, can_master=False) == 2
    assert L.next_box(3, L.EASY, can_master=False) == 3
    assert L.next_box(3, L.STRUGGLED, can_master=False) == 3


def test_quiz_extras_are_weak_letters_weakest_first_and_capped():
    cards = [L.Card(i, g, 3) for i, g in enumerate("ABCDE")]
    assert L.quiz_extras(cards) == []  # all mastered
    for i, box in ((1, 2), (3, 1), (0, 1), (4, 2)):
        cards[i].box = box
    assert [c.gloss for c in L.quiz_extras(cards)] == ["A", "D", "B"]


def test_schedule_intervals_include_mastered():
    assert [n for n in range(1, 9) if L.is_due(1, n)] == list(range(1, 9))
    assert [n for n in range(1, 9) if L.is_due(2, n)] == [2, 4, 6, 8]
    assert [n for n in range(1, 9) if L.is_due(3, n)] == [4, 8]


def test_empty_sessions_are_skipped():
    assert L.first_due_session([1, 3], 3) == 3
    assert L.first_due_session([3, 3], 1) == 4
    assert L.first_due_session([2], 3) == 4
    assert L.first_due_session([], 1) is None


def test_review_set_is_weakest_first_and_capped():
    now = datetime.now(timezone.utc)
    cards = [L.Card(i, f"S{i:02}", 1, avg_time_ms=1000) for i in range(12)]
    cards.append(L.Card(99, "OLD", 1, last_failed_at=now - timedelta(days=1)))
    cards.append(L.Card(98, "NEW", 1, last_failed_at=now))
    cards.append(L.Card(97, "B2", 2))
    out = L.review_set(cards, 1)
    assert len(out) == L.SET_SIZE
    assert [c.gloss for c in out[:2]] == ["NEW", "OLD"]
    assert "B2" not in [c.gloss for c in out]  # box 2 isn't due in session 1


# ---- API ----

@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)
    with TestSession() as db:
        lesson = Lesson(title="FSL Alphabet", description="A to Z", order_index=1)
        for i, g in enumerate(GLOSSES, 1):
            db.add(Sign(lesson=lesson, gloss=g, meaning_en=g, motion_type="static", order_index=i))
        db.add(Lesson(title="Hidden", description="not deployed", order_index=2,
                      signs=[Sign(gloss="Z", meaning_en="Z", motion_type="static", order_index=1)]))
        db.add(Class(name="Section A", join_code="ABC234", deployments=[ClassLesson(lesson=lesson)]))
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
    c.engine = engine
    yield c
    app.dependency_overrides.clear()


def auth(client, email="ana@example.com"):
    r = client.post("/api/v1/auth/register", json={"name": "Ana", "email": email, "password": "secret-pass-1"})
    headers = {"Authorization": f"Bearer {r.json()['data']['access_token']}"}
    assert client.post("/api/v1/classes/join", json={"code": "abc234"}, headers=headers).status_code == 200
    return headers


def sid(client, gloss):
    with client.session_factory() as db:
        return db.scalar(select(Sign.id).where(Sign.gloss == gloss))


def learn(client, h, gloss, time_ms=5000, resets=1):
    s = sid(client, gloss)
    assert client.post(f"/api/v1/progress/me/signs/{s}/complete", headers=h).status_code == 200
    return attempt(client, h, gloss, mode="learn", time_ms=time_ms, resets=resets)


def attempt(client, h, gloss, mode="review", accepted=True, time_ms=2000, resets=0, session=1, **extra):
    body = {"sign_id": sid(client, gloss), "mode": mode, "accepted": accepted, "time_ms": time_ms,
            "resets": resets, "avg_confidence": 0.9, **extra}
    if mode == "review":
        body["review_session"] = session
    return client.post("/api/v1/adaptive/attempts", json=body, headers=h)


def state(client, h):
    r = client.get("/api/v1/adaptive/state", headers=h)
    assert r.status_code == 200
    return r.json()["data"]


def review_set(client, h):
    data = state(client, h)
    return {**data["review"], "trouble": data["trouble"], "mastered": data["mastered"]}


def test_first_learn_attempt_places_and_later_practice_moves_the_box(client):
    h = auth(client)
    first = learn(client, h, "A", time_ms=3000).json()["data"]
    assert (first["placed"], first["box_before"], first["box"], first["strength"]) == (True, None, 2, "learning")
    again = learn(client, h, "A", time_ms=2000).json()["data"]  # easy, but Learn can't master
    assert (again["placed"], again["box_before"], again["box"], again["strength"]) == (False, 2, 2, "learning")
    assert learn(client, h, "A", time_ms=20000).json()["data"]["box"] == 2  # struggled: stays
    assert learn(client, h, "A", time_ms=20000).json()["data"]["box"] == 2
    assert attempt(client, h, "A", mode="quiz").json()["data"]["box"] == 3  # a quiz can master it
    assert learn(client, h, "A", time_ms=2000).json()["data"]["box"] == 3  # and Learn keeps it there
    assert learn(client, h, "B", time_ms=3000, resets=4).json()["data"]["outcome"] == "easy"  # resets aren't judged
    with client.session_factory() as db:
        assert db.scalar(select(SignAttempt.mode).limit(1)) == "learn"


def test_review_moves_boxes_and_reports_the_decision(client):
    h = auth(client)
    learn(client, h, "A")  # 5000 ms: easy -> box 2
    data = attempt(client, h, "A").json()["data"]
    assert (data["outcome"], data["box_before"], data["box"]) == ("easy", 2, 3)
    assert (data["strength_before"], data["strength"]) == ("learning", "mastered")
    assert attempt(client, h, "A", time_ms=9000).json()["data"]["box"] == 3
    assert attempt(client, h, "A", accepted=False, time_ms=10000).json()["data"]["box"] == 1


def test_section_quiz_due_once_the_section_is_learned(client):
    h = auth(client)
    data = state(client, h)
    assert [s["glosses"] for s in data["sections"]] == [list("ABCDE"), list("FGHIJKL")]
    assert data["quiz"] is None
    for g in "ABCD":
        assert learn(client, h, g, time_ms=3000).json()["data"]["quiz"] is None
    data = learn(client, h, "E", time_ms=9000).json()["data"]
    assert data["quiz"]["section"] == 0
    assert [(s["gloss"], s["needed"]) for s in data["quiz"]["signs"]] == [(g, 2) for g in "ABCDE"]
    assert [s["passed"] for s in data["sections"]] == [False, False]


def test_section_quiz_needs_two_correct_signs_per_letter(client):
    h = auth(client)
    for g in "ABCDE":
        learn(client, h, g, time_ms=3000)
    attempt(client, h, "A", mode="quiz")
    attempt(client, h, "B", mode="quiz", accepted=False)  # "Don't know" doesn't count
    quiz = state(client, h)["quiz"]
    assert {s["gloss"]: s["needed"] for s in quiz["signs"]} == {"A": 1, "B": 2, "C": 2, "D": 2, "E": 2}

    for g in "ABCDE":
        attempt(client, h, g, mode="quiz")
    for g in "BCDE":
        attempt(client, h, g, mode="quiz", time_ms=9000)  # struggled still counts as signed right
    data = state(client, h)
    assert data["quiz"] is None and [s["passed"] for s in data["sections"]] == [True, False]


def test_next_quiz_brings_back_weak_letters_from_earlier_sections(client):
    h = auth(client)
    for g in "ABCDE":
        learn(client, h, g, time_ms=3000)
    for g in "ABCDE" * 2:
        attempt(client, h, g, mode="quiz")  # all mastered...
    attempt(client, h, "C", mode="quiz", accepted=False)  # ...except C, back to Weak
    for g in "FGHIJKL":
        learn(client, h, g, time_ms=3000)
    quiz = state(client, h)["quiz"]
    assert quiz["section"] == 1
    assert [(s["gloss"], s["needed"]) for s in quiz["signs"]] == [(g, 2) for g in "FGHIJKL"] + [("C", 1)]


def test_confusion_is_tracked(client):
    h = auth(client)
    learn(client, h, "E", time_ms=9000)
    attempt(client, h, "E", mode="learn", time_ms=9000, confused_with="B")
    assert {l["gloss"]: l["confused_with"] for l in state(client, h)["letters"]}["E"] == "B"


def test_review_set_due_letters_and_trouble(client):
    h = auth(client)
    learn(client, h, "A", time_ms=9000)  # box 1
    learn(client, h, "B", time_ms=3000)  # box 2: due every 2nd session
    data = review_set(client, h)
    assert data["session"] == 1
    assert [s["gloss"] for s in data["signs"]] == ["A"]
    assert data["trouble"] == ["A"]

    attempt(client, h, "A", session=1)  # easy -> box 2
    data = review_set(client, h)
    assert data["session"] == 2 and sorted(s["gloss"] for s in data["signs"]) == ["A", "B"]
    assert data["trouble"] == []


def test_review_set_caps_at_ten_and_skips_empty_sessions(client):
    h = auth(client)
    for g in GLOSSES:
        learn(client, h, g, time_ms=9000)
    assert len(review_set(client, h)["signs"]) == L.SET_SIZE

    h2 = auth(client, "ben@example.com")
    learn(client, h2, "A", time_ms=3000)
    attempt(client, h2, "A", mode="quiz")  # mastered only: nothing due until session 4
    data = review_set(client, h2)
    assert data["session"] == 4 and [s["gloss"] for s in data["signs"]] == ["A"]


def test_letters_completed_before_review_mode_count_as_box_1(client):
    h = auth(client)
    client.post(f"/api/v1/progress/me/signs/{sid(client, 'C')}/complete", headers=h)
    data = review_set(client, h)
    assert [(s["gloss"], s["box"]) for s in data["signs"]] == [("C", 1)]
    assert data["trouble"] == []  # no attempts yet, so not a trouble letter


def test_old_five_box_values_count_as_mastered(client):
    h = auth(client)
    learn(client, h, "A")
    with client.session_factory() as db:
        db.execute(text("UPDATE learner_sign_progress SET box = 5"))
        db.commit()
    assert state(client, h)["letters"][0]["strength"] == "mastered"
    data = attempt(client, h, "A", time_ms=9000).json()["data"]
    assert (data["box_before"], data["box"]) == (3, 3)


def test_attempt_validation_and_visibility(client):
    h = auth(client)
    assert attempt(client, h, "Z").status_code == 404  # lesson not deployed to the class
    assert attempt(client, h, "A", time_ms=-1).status_code == 422
    assert attempt(client, h, "A", resets=101).status_code == 422
    r = client.post("/api/v1/adaptive/attempts", headers=h, json={
        "sign_id": sid(client, "A"), "mode": "review", "accepted": True, "time_ms": 1, "resets": 0})
    assert r.status_code == 422  # review needs a session number
    assert attempt(client, h, "A", mode="learn", accepted=False).status_code == 422
    assert attempt(client, h, "A", confused_with="n; drop").status_code == 422
    assert attempt(client, h, "A", mode="exam").status_code == 422
    assert attempt(client, h, "A", mode="checkpoint").status_code == 422  # replaced by section quizzes
    assert client.get("/api/v1/adaptive/state").status_code == 401


def test_review_data_is_private(client):
    ana = auth(client)
    ben = auth(client, "ben@example.com")
    learn(client, ana, "A", time_ms=9000)
    assert review_set(client, ben)["signs"] == []


def test_upgrade_schema_adds_box_once():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE learner_sign_progress (id INTEGER PRIMARY KEY, status VARCHAR(20))"))
        conn.execute(text("INSERT INTO learner_sign_progress (status) VALUES ('mastered')"))
    upgrade_schema(engine)
    upgrade_schema(engine)
    assert "box" in {c["name"] for c in inspect(engine).get_columns("learner_sign_progress")}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT status, box FROM learner_sign_progress")).one() == ("mastered", None)


def test_upgrade_schema_adds_attempt_columns_once():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE sign_attempts (id INTEGER PRIMARY KEY, outcome VARCHAR(10))"))
        conn.execute(text("INSERT INTO sign_attempts (outcome) VALUES ('easy')"))
    upgrade_attempts(engine)
    upgrade_attempts(engine)
    cols = {c["name"] for c in inspect(engine).get_columns("sign_attempts")}
    assert {"hint_used", "confused_with"} <= cols
    with engine.connect() as conn:
        assert conn.execute(text("SELECT outcome, confused_with FROM sign_attempts")).one() == ("easy", None)


def test_mastery_percent_counts_strength_not_just_completion():
    assert L.mastery_percent([], 26) == 0
    assert L.mastery_percent([1] * 26, 26) == 33       # all learned, all weak
    assert L.mastery_percent([None] * 26, 26) == 33    # no box yet counts as weak
    assert L.mastery_percent([3] * 26, 26) == 100      # only all mastered is 100
    assert L.mastery_percent([3, 2], 4) == 42
    assert L.mastery_percent([9], 1) == 100            # capped
    assert L.mastery_percent([3], 0) == 0


def test_state_reports_progress_by_strength(client):
    h = auth(client)
    learn(client, h, "A", time_ms=3000)  # box 2
    data = state(client, h)
    assert data["total"] == len(GLOSSES) and data["completed"] == 1
    assert data["progress"] == round(100 * 2 / (3 * len(GLOSSES)))

