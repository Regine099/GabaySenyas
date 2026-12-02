# GabaySenyas Backend

The server side of GabaySenyas.

## Responsibilities

- Authentication and authorization (learner, admin)
- Lesson and sign catalog, FSL review gate
- Validation of incoming landmark sequences
- Sign recognition (sequence model inference)
- Scoring against validated reference sequences, and rating
- Feedback tips
- Adaptive rules (sign status, lesson unlock, recommendations)
- Attempt history and progress
- Analytics for administrators
- `/admin/*` APIs (implemented inside the owning modules)

## Stack

- Python, FastAPI, SQLAlchemy, SQLite (prototype), NumPy
- Sequence model trained in `ml/` and loaded from `MODEL_PATH`

## Domain Modules

```text
src/modules/
├── auth/         login, register, tokens
├── users/        profiles, roles, accounts, settings
├── lessons/      lesson catalog, difficulty order
├── signs/        sign catalog, media, review status, reference sequences
├── recognition/  preprocessing + model inference (no routes)
├── scoring/      alignment, score, rating (no routes)
├── feedback/     deviations → tips (no routes)
├── adaptive/     sign status, unlock, recommendations (no routes)
├── progress/     attempt orchestration, history, progress views
└── analytics/    admin aggregates
```

Follow `docs/TECHNICAL_ARCHITECTURE.md`, `docs/SYSTEM_MAP.md`, and `docs/API_CONTRACTS.md` before implementing a module.

## Layout

```text
backend/
├── main.py
├── requirements.txt
├── .env.example
├── scripts/     seed_content.py
├── tests/
└── src/
    ├── core/        config.py, database.py, security.py
    └── modules/     (domain modules above)
```

Run: `uvicorn main:app --reload` from inside `backend/`.
Tests: `pytest` from inside `backend/`.
Seed lessons: `python -m scripts.seed_content` from inside `backend/`. Run it once on a new database, and again after editing `seed/lessons/lessons.json` or `seed/signs/signs.json`. Re-running updates existing rows instead of duplicating them.

FSL Teachers sign in and land on `/teacher/classes`, where they create classes and deploy lesson packages (such as the FSL Alphabet) to them; each teacher sees only their own classes. Admins see every class. Create an admin (or promote an existing account) with `python -m scripts.create_admin` from inside `backend/`; sign-up can never create an admin.

Classes: FSL Teachers create a class (name + lesson from a dropdown) on `/teacher/classes` and share its 6-character class code. Signers join with that code on their home page; a signer sees only lessons deployed to classes they joined (enforced by the API: `/lessons`, `/lessons/{id}`, and sign completion). Existing databases get the `classes.join_code` column added automatically on startup.
