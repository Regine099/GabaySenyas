Adaptive learning (rule-based Leitner boxes, no trained model).

- `adaptive_service.py`: the rules as pure functions: placement, rating (easy / struggled / failed),
  box moves (Weak, Learning, Mastered), sections of five letters and quiz extras, confusion, and the
  spaced review schedule.
- `adaptive_model.py`: `sign_attempts`, one row per attempt in Learn, a section quiz or review.
- `adaptive_router.py`:
  - `POST /api/v1/adaptive/attempts` saves an attempt and returns the decision (box change, sections, quiz due).
  - `GET /api/v1/adaptive/state` returns letter strengths, sections (passed or not), the quiz that is due,
    the next review set and trouble letters.

Section quiz (Quizlet-style): when all letters of a section are learned, its quiz is due. Each section letter
must be signed right `QUIZ_PASS` times (accepted quiz attempts, counted across tries), and the quiz also asks
up to `QUIZ_EXTRA` weak letters from earlier sections once. The next section's letters unlock when it's passed.
