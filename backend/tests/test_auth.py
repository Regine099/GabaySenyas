import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from main import app
from src.core.database import Base, get_db
from src.modules.users.users_model import User


@pytest.fixture
def client():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, expire_on_commit=False)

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


ANA = {"name": "Ana Santos", "email": "Ana@Example.com", "password": "secret-pass-1"}


def register(client, **overrides):
    return client.post("/api/v1/auth/register", json={**ANA, **overrides})


def test_register_creates_learner_and_returns_token(client):
    r = register(client)
    assert r.status_code == 201
    data = r.json()["data"]
    assert data["access_token"]
    assert data["user"] == {"id": 1, "name": "Ana Santos", "email": "ana@example.com", "role": "learner"}


def test_register_as_teacher(client):
    r = register(client, role="teacher")
    assert r.status_code == 201
    assert r.json()["data"]["user"]["role"] == "teacher"


@pytest.mark.parametrize("role", ["admin", "superuser", ""])
def test_register_rejects_privileged_or_unknown_role(client, role):
    assert register(client, role=role).status_code == 422
    with client.session_factory() as db:
        assert db.query(User).count() == 0


def test_password_is_hashed(client):
    register(client)
    with client.session_factory() as db:
        user = db.get(User, 1)
        assert user.password_hash != ANA["password"]
        assert user.password_hash.startswith("$2")


def test_register_duplicate_email_case_insensitive(client):
    register(client)
    r = register(client, email="ANA@example.com")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "EMAIL_TAKEN"


@pytest.mark.parametrize(
    "overrides",
    [{"email": "not-an-email"}, {"password": "short"}, {"name": "   "}, {"password": "é" * 40}],
)
def test_register_validation_errors(client, overrides):
    r = register(client, **overrides)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_login_success_and_me(client):
    register(client)
    r = client.post("/api/v1/auth/login", json={"email": " ana@EXAMPLE.com ", "password": ANA["password"]})
    assert r.status_code == 200
    token = r.json()["data"]["access_token"]

    me = client.get("/api/v1/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["data"]["email"] == "ana@example.com"


@pytest.mark.parametrize(
    "creds",
    [{"email": "ana@example.com", "password": "wrong-password"}, {"email": "nobody@example.com", "password": "x" * 10}],
)
def test_login_invalid_credentials(client, creds):
    register(client)
    r = client.post("/api/v1/auth/login", json=creds)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_login_inactive_account(client):
    register(client)
    with client.session_factory() as db:
        db.get(User, 1).is_active = False
        db.commit()
    r = client.post("/api/v1/auth/login", json={"email": ANA["email"], "password": ANA["password"]})
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "ACCOUNT_INACTIVE"


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer not-a-real-token"}])
def test_me_requires_valid_token(client, headers):
    r = client.get("/api/v1/me", headers=headers)
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHENTICATED"


LOGIN = {"email": ANA["email"], "password": ANA["password"]}


@pytest.mark.parametrize(("registered", "chosen", "status"), [
    ("learner", "learner", 200), ("teacher", "teacher", 200), (None, None, 200),
    ("learner", "teacher", 403), ("teacher", "learner", 403),
])
def test_login_account_type(client, registered, chosen, status):
    register(client, **({"role": registered} if registered else {}))
    r = client.post("/api/v1/auth/login", json={**LOGIN, **({"role": chosen} if chosen else {})})
    assert r.status_code == status
    if status == 403:
        assert r.json()["error"]["code"] == "WRONG_ACCOUNT_TYPE"


def test_login_wrong_password_does_not_reveal_account_type(client):
    register(client, role="teacher")
    r = client.post("/api/v1/auth/login", json={**LOGIN, "password": "wrong-password", "role": "learner"})
    assert r.status_code == 401


@pytest.mark.parametrize("chosen", ["learner", "teacher"])
def test_admin_can_sign_in_with_either_type(client, chosen):
    register(client)
    with client.session_factory() as db:
        db.get(User, 1).role = "admin"
        db.commit()
    assert client.post("/api/v1/auth/login", json={**LOGIN, "role": chosen}).status_code == 200


def test_login_rejects_admin_as_account_type(client):
    register(client)
    assert client.post("/api/v1/auth/login", json={**LOGIN, "role": "admin"}).status_code == 422
