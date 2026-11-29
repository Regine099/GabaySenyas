from fastapi import APIRouter, Depends

from src.core.security import get_current_user

from .users_model import User
from .users_schema import UserOut

router = APIRouter(prefix="/api/v1", tags=["users"])


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return {"data": UserOut.model_validate(user).model_dump()}
