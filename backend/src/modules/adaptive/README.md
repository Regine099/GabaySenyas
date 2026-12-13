Adaptive learning (rule-based Leitner boxes, no trained model).

- `adaptive_service.py`: the rules as pure functions: placement, rating (easy / struggled / failed),
  box moves (Weak, Learning, Mastered), checkpoints, confusion, and the spaced review schedule.
- `adaptive_model.py`: `sign_attempts`, one row per attempt in Learn, a checkpoint or review.
- `adaptive_router.py`:
  - `POST /api/v1/adaptive/attempts` saves an attempt and returns the decision (box change, checkpoint).
  - `GET /api/v1/adaptive/state` returns letter strengths, a pending checkpoint, the next review set and trouble letters.
