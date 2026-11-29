import json
from pathlib import Path

from sqlalchemy import select

from src.core.database import SessionLocal, init_db
from src.modules.lessons.lessons_model import Lesson, Sign, SignStep

SEED = Path(__file__).resolve().parents[2] / "seed"


def main() -> None:
    init_db()  # creates any missing tables
    lessons = json.loads((SEED / "lessons" / "lessons.json").read_text(encoding="utf-8"))
    signs = json.loads((SEED / "signs" / "signs.json").read_text(encoding="utf-8"))

    with SessionLocal() as db:
        # 1. Lessons: find by title, or create a new one
        by_title: dict[str, Lesson] = {}
        for row in lessons:
            lesson = db.scalar(select(Lesson).where(Lesson.title == row["title"])) or Lesson(title=row["title"])
            for key in ("description", "difficulty_level", "order_index", "review_status"):
                setattr(lesson, key, row[key])
            db.add(lesson)
            by_title[lesson.title] = lesson
        db.flush()  # gives each lesson its id

        # 2. Signs: find by (lesson, letter), or create a new one
        for row in signs:
            lesson = by_title[row["lesson"]]
            sign = db.scalar(
                select(Sign).where(Sign.lesson_id == lesson.id, Sign.gloss == row["gloss"])
            ) or Sign(lesson=lesson, gloss=row["gloss"])
            for key in ("meaning_en", "motion_type", "demo_media_url", "tip", "order_index", "review_status"):
                setattr(sign, key, row.get(key))
            db.add(sign)

            # 3. Steps: remove the old ones, then add the steps from the JSON
            sign.steps.clear()
            db.flush()
            sign.steps.extend(SignStep(step_number=i + 1, instruction=t) for i, t in enumerate(row["steps"]))

        db.commit()  # save everything
    print(f"Seeded {len(lessons)} lesson(s), {len(signs)} sign(s)")


if __name__ == "__main__":
    main()