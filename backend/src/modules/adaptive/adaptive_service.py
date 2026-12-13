"""The adaptive learning rules (Leitner spaced repetition). Rule-based: fixed thresholds, no model is trained.

A letter sits in box 1 (Weak), 2 (Learning) or 3 (Mastered). The first Learn attempt places it; every
later attempt moves it up (easy), keeps it (struggled) or drops it to box 1 (failed). Practising again in
Learn can't make a letter Mastered: only section quizzes and review can (signing from memory).

The course is split into sections of five letters (Quizlet-style rounds). Once a section's letters are
learned, its quiz is due: every letter must be signed right QUIZ_PASS times, and a missed letter comes
back until it is. The quiz also brings back weak letters from earlier sections. The next section's
letters unlock when the quiz is passed. After the course, spaced review shows weak letters most often.
"""
from collections import Counter
from dataclasses import dataclass
from datetime import datetime

MIN_BOX = 1
MASTERED_BOX = 3
# Box b is due in review session n when n % INTERVALS[b] == 0: Weak every session, Learning every 2nd,
# Mastered every 4th.
INTERVALS = {1: 1, 2: 2, 3: 4}
SET_SIZE = 10
TROUBLE_SIZE = 3

# Easy: the sign is accepted within this time, counted from when the camera first read it as the right
# letter (so the model settling on the sign at the start doesn't count against the learner). Resets are
# recorded but not judged separately: a reset already costs time.
EASY_MS = 5000

SECTION_SIZE = 5
# Correct signs (accepted quiz attempts) each section letter needs to pass its quiz.
QUIZ_PASS = 2
# Weak letters from earlier sections a quiz brings back (weakest first, asked once each).
QUIZ_EXTRA = 3
# Confusion: the same wrong letter in this many of the recent attempts.
CONFUSION_WINDOW = 5

EASY, STRUGGLED, FAILED = "easy", "struggled", "failed"
WEAK, LEARNING, MASTERED = "weak", "learning", "mastered"


def classify(accepted: bool, time_ms: int, hint_used: bool = False) -> str:
    """Easy needs a quick sign without the hint (mastering is from memory); a hint caps it at Struggled."""
    if not accepted:
        return FAILED
    if time_ms <= EASY_MS and not hint_used:
        return EASY
    return STRUGGLED


def strength(box: int | None) -> str | None:
    """The label the learner sees; None for a letter not placed yet."""
    if box is None:
        return None
    if box <= MIN_BOX:
        return WEAK
    if box < MASTERED_BOX:
        return LEARNING
    return MASTERED


def place(outcome: str) -> int:
    """Starting box from the first Learn attempt: Learning if it was easy, else Weak. Never Mastered:
    mastering takes a good sign from memory (a section quiz or review)."""
    return MIN_BOX + 1 if outcome == EASY else MIN_BOX


def next_box(box: int, outcome: str, can_master: bool = True) -> int:
    """can_master=False (practice in Learn): an easy sign moves the letter up to Learning at most, but a
    letter that is already Mastered stays there."""
    if outcome == EASY:
        top = MASTERED_BOX if can_master else max(box, MASTERED_BOX - 1)
        return min(box + 1, top)
    if outcome == FAILED:
        return MIN_BOX
    return box


def is_due(box: int, session: int) -> bool:
    return session % INTERVALS[box] == 0


def first_due_session(boxes: list[int], start: int) -> int | None:
    """The first session from `start` with something due, skipping empty ones; None without letters."""
    if not boxes:
        return None
    return next(n for n in range(start, start + max(INTERVALS.values()))
                if any(is_due(b, n) for b in boxes))


@dataclass
class Card:
    sign_id: int
    gloss: str
    box: int
    last_failed_at: datetime | None = None
    avg_time_ms: float | None = None
    confused_with: str | None = None


def _weakness(c: Card) -> tuple:
    # Lowest box first, then the most recent failure, then the slowest average recall.
    failed = -c.last_failed_at.timestamp() if c.last_failed_at else 0.0
    return (c.box, failed, -(c.avg_time_ms or 0.0), c.gloss)


def review_set(cards: list[Card], session: int) -> list[Card]:
    return sorted((c for c in cards if is_due(c.box, session)), key=_weakness)[:SET_SIZE]


def trouble(cards: list[Card]) -> list[Card]:
    """Letters back in box 1 after real attempts, for the "Having trouble with …" card."""
    return sorted((c for c in cards if c.box == MIN_BOX and (c.last_failed_at or c.avg_time_ms)),
                  key=_weakness)[:TROUBLE_SIZE]


def confused_with(recent: list[str | None]) -> str | None:
    """The letter most often seen instead of this one in the recent attempts (newest first), if any."""
    seen = Counter(c for c in recent[:CONFUSION_WINDOW] if c)
    return seen.most_common(1)[0][0] if seen else None


def sections(items: list) -> list[list]:
    """Consecutive groups of SECTION_SIZE; a short leftover joins the last group (A-Z ends with U-Z)."""
    groups = [items[i:i + SECTION_SIZE] for i in range(0, len(items), SECTION_SIZE)]
    if len(groups) > 1 and len(groups[-1]) <= SECTION_SIZE // 2:
        leftover = groups.pop()
        groups[-1] += leftover
    return groups


def quiz_extras(earlier: list[Card]) -> list[Card]:
    """Weak letters (not Mastered) from earlier sections that a quiz brings back, weakest first."""
    return sorted((c for c in earlier if c.box < MASTERED_BOX), key=_weakness)[:QUIZ_EXTRA]


def mastery_percent(boxes: list[int | None], total: int) -> int:
    """Course progress by strength, 0-100: each learned letter counts box/3 (a letter without a box yet
    counts as box 1), unlearned letters count 0. Only all letters Mastered gives 100."""
    if total <= 0:
        return 0
    points = sum(min(b or MIN_BOX, MASTERED_BOX) for b in boxes)
    return round(100 * points / (MASTERED_BOX * total))
