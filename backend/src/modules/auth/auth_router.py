from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from src.core.database import get_db

from . import auth_service
from .auth_schema import LoginIn, RegisterIn

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    return {"data": auth_service.register(db, body)}


@router.post("/login")
def login(body: LoginIn, db: Session = Depends(get_db)):
    return {"data": auth_service.login(db, body)}
