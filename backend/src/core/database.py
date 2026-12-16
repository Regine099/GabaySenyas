"""SQLAlchemy engine, session factory, and Base."""
from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from src.core.config import settings

_connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(settings.database_url, connect_args=_connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    """Create missing tables. Prototype only; swap for migrations if the schema starts changing."""
    import src.modules.users.users_model  # noqa: F401  (registers the model on Base)
    import src.modules.lessons.lessons_model  # noqa: F401  (registers the model on Base)
    import src.modules.progress.progress_model  # noqa: F401  (registers the model on Base)
    import src.modules.adaptive.adaptive_model  # noqa: F401  (registers the model on Base)

    Base.metadata.create_all(bind=engine)
    _remove_teachers_and_classes()
    src.modules.progress.progress_model.upgrade_schema(engine)
    src.modules.adaptive.adaptive_model.upgrade_schema(engine)


def _remove_teachers_and_classes() -> None:
    """GabaySenyas is self-paced for signers only: drop the old class tables and FSL Teacher accounts."""
    from sqlalchemy import text

    with engine.begin() as conn:
        for table in ("class_members", "class_lessons", "classes"):
            conn.execute(text(f"DROP TABLE IF EXISTS {table}"))
        teachers = "SELECT id FROM users WHERE role = 'teacher'"
        for table in ("sign_attempts", "learner_sign_progress", "learner_exam_progress"):
            conn.execute(text(f"DELETE FROM {table} WHERE learner_id IN ({teachers})"))
        conn.execute(text("DELETE FROM users WHERE role = 'teacher'"))
