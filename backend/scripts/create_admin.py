"""Create an admin account, or promote an existing account to admin.

Run from inside backend/:  python -m scripts.create_admin
"""
from getpass import getpass

from sqlalchemy import select

from src.core.database import SessionLocal, init_db
from src.core.security import hash_password
from src.modules.auth.auth_schema import RegisterIn
from src.modules.users.users_model import ROLE_ADMIN, User


def main() -> None:
    init_db()
    email = input("Admin email: ").strip().lower()
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if user is not None:
            user.role = ROLE_ADMIN
            db.commit()
            print(f"{email} is now an admin.")
            return
        name = input("Full name: ").strip()
        password = getpass("Password: ")
        if password != getpass("Confirm password: "):
            raise SystemExit("Passwords do not match.")
        body = RegisterIn(name=name, email=email, password=password)  # same validation as sign-up
        db.add(User(name=body.name, email=body.email, password_hash=hash_password(body.password), role=ROLE_ADMIN))
        db.commit()
        print(f"Created admin {body.email}.")


if __name__ == "__main__":
    main()
