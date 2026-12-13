"""Load landmark samples and split them into train / validation / test.

Every data source (images, webcam recordings, videos) is first converted to
<root>/<LABEL>/<id>.json. Training reads one or more such roots and adds them
together (by default the image dataset plus the webcam recordings), so new
recordings are extra data on top of the images.

Splitting:
  * Samples with meta.signer are split BY SIGNER (no person in two splits),
    once there are at least MIN_SIGNERS signers.
  * With fewer signers a signer split can't work (one person would land in a
    single split, possibly only in test), so their recordings are split per
    sample like the images.
  * Samples without a signer (e.g. scraped images) are always split per sample;
    the result is then NOT signer-independent and the report says so.
"""
from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from sklearn.model_selection import StratifiedGroupKFold

from common import IMAGE_LANDMARKS_DIR, LANDMARKS_DIR, pp

DEFAULT_ROOTS = [IMAGE_LANDMARKS_DIR, LANDMARKS_DIR]
MIN_SIGNERS = 3


@dataclass
class Sample:
    label: str
    track: np.ndarray  # clean (frames, 21, 3)
    kind: str          # "image" | "webcam" | ...
    signer: str | None
    path: Path

    def group(self, by_signer: bool) -> str:
        return f"signer:{self.signer}" if self.signer and by_signer else f"sample:{self.path}"


def load_samples(roots: list[Path] | None = None, labels: list[str] | None = None) -> list[Sample]:
    roots = [r for r in (roots or DEFAULT_ROOTS) if r.is_dir()]
    if not roots:
        raise SystemExit("No data folders found. Run images_to_landmarks.py or webcam.py record first.")
    samples, skipped = [], 0
    label_dirs = sorted((p for r in roots for p in r.iterdir() if p.is_dir() and not p.name.startswith("_")),
                        key=lambda p: (p.name, str(p)))
    for label_dir in label_dirs:
        if labels and label_dir.name not in labels:
            continue
        for f in sorted(label_dir.glob("*.json")):
            seq = json.loads(f.read_text(encoding="utf-8"))
            try:
                track = pp.clean_track(pp.extract_hand_track(seq))
            except ValueError:
                skipped += 1
                continue
            meta = seq.get("meta") or {}
            samples.append(Sample(label_dir.name, track, meta.get("kind", "unknown"), meta.get("signer"), f))
    if skipped:
        print(f"Skipped {skipped} samples without a usable hand")
    if not samples:
        raise SystemExit(f"No usable samples under {', '.join(map(str, roots))}")
    print("Data: " + ", ".join(f"{r} ({sum(1 for s in samples if r in s.path.parents)})" for r in roots))
    return samples


def _fold(samples, frac, seed, by_signer):
    """One stratified, group-aware hold-out of about `frac` of the samples."""
    n_splits = max(2, round(1 / frac))
    groups = [s.group(by_signer) for s in samples]
    if len(set(groups)) < n_splits:
        raise SystemExit(
            f"Need at least {n_splits} signers/groups to split, found {len(set(groups))}. "
            "Record more signers or pass --test-signers."
        )
    y = [s.label for s in samples]
    sgkf = StratifiedGroupKFold(n_splits=n_splits, shuffle=True, random_state=seed)
    keep, hold = next(sgkf.split(np.zeros(len(samples)), y, groups))
    return [samples[i] for i in keep], [samples[i] for i in hold]


def split_samples(samples, val_frac=0.15, test_frac=0.15, seed=42, test_signers=None):
    if test_signers:
        test = [s for s in samples if s.signer in test_signers]
        rest = [s for s in samples if s.signer not in test_signers]
        if not test:
            raise SystemExit(f"No samples from test signers {test_signers}")
    signers = {s.signer for s in samples if s.signer}
    by_signer = bool(test_signers) or len(signers) >= MIN_SIGNERS
    if signers and not by_signer:
        print(f"Only {len(signers)} signer(s) recorded (need {MIN_SIGNERS} to split by signer): "
              "their recordings are split per sample, so the test score is not signer-independent.")
    if not test_signers:
        rest, test = _fold(samples, test_frac, seed, by_signer)
    train, val = _fold(rest, val_frac / (1 - test_frac), seed + 1, by_signer)
    return {"train": train, "val": val, "test": test}


def describe(splits) -> dict:
    out = {}
    for name, items in splits.items():
        out[name] = {
            "n": len(items),
            "per_label": dict(sorted(Counter(s.label for s in items).items())),
            "per_kind": dict(Counter(s.kind for s in items)),
            "signers": sorted({s.signer for s in items if s.signer}),
        }
    train_signers = {s.signer for s in splits["train"] if s.signer}
    out["signer_independent"] = (all(s.signer for items in splits.values() for s in items)
                                 and not train_signers & {s.signer for s in splits["test"]})
    return out
