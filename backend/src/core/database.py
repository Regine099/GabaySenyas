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
    import src.modules.classes.classes_model  # noqa: F401  (registers the model on Base)
    import src.modules.adaptive.adaptive_model  # noqa: F401  (registers the model on Base)

    Base.metadata.create_all(bind=engine)
    src.modules.classes.classes_model.upgrade_schema(engine)
    src.modules.progress.progress_model.upgrade_schema(engine)
    src.modules.adaptive.adaptive_model.upgrade_schema(engine)
