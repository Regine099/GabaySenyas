"""GabaySenyas backend entry point.

Implementation should follow the domain boundaries documented in docs/.
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI

from src.core.config import settings
from src.core.database import init_db
from src.core.errors import register_error_handlers
from src.modules.auth.auth_router import router as auth_router
from src.modules.users.users_router import router as users_router
from src.modules.lessons.lessons_router import router as lessons_router
from src.modules.progress.progress_router import router as progress_router
from src.modules.classes.classes_router import router as classes_router
from src.modules.adaptive.adaptive_router import router as adaptive_router


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="GabaySenyas API", version="0.1.0", lifespan=lifespan)
register_error_handlers(app)

app.include_router(auth_router)
app.include_router(users_router)
app.include_router(lessons_router)
app.include_router(progress_router)
app.include_router(classes_router)
app.include_router(adaptive_router)

if settings.dev_recognition:
    from src.modules.recognition.dev_routes import router as dev_recognition_router

    app.include_router(dev_recognition_router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "gabaysenyas-backend"}