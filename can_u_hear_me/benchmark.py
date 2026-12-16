"""Build and verify the paired synthetic WAV release, independently of the server."""
import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np
from scipy.io import wavfile

from .dataset import family, manifest
from .dsp import FS, observe
from .study import provenance

SEED = 1729
VIEWS = {"clean": None, "white_10": ("white", 10), "white_00": ("white", 0),
         "white_20": ("white", 20), "colored_10": ("colored", 10)}


def pcm(x: np.ndarray) -> np.ndarray:
    return np.clip(np.rint(x * 32768), -32768, 32767).astype("<i2")


def build(root: Path) -> None:
    root.mkdir(parents=True, exist_ok=False)
    records = []
    for row in manifest(SEED):
        x = family(SEED, row)
        for view, condition in VIEWS.items():
            y, clip = x, 0.
            if condition:
                noise, snr = condition
                rng = np.random.default_rng([SEED, 2, row["id"]])
                y, clip = observe(x, rng, snr, noise, 12)
            path = root / row["split"] / view / f"f{row['id']:04}.wav"
            path.parent.mkdir(parents=True, exist_ok=True)
            wavfile.write(path, FS, pcm(y))
            records.append(dict(**row, view=view, path=path.relative_to(root).as_posix(),
                                clipped_fraction=clip, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
    with (root / "manifest.csv").open("w", newline="", encoding="utf8") as out:
        writer = csv.DictWriter(out, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)
    info = dict(source="simulation", seed=SEED, sample_rate=FS, samples=2*FS,
                observation_bits=12, views=VIEWS, environment=provenance())
    (root / "metadata.json").write_text(json.dumps(info, indent=2), encoding="utf8")


def verify(root: Path) -> None:
    with (root / "manifest.csv").open(newline="", encoding="utf8") as src:
        rows = list(csv.DictReader(src))
    expected = {r["id"]: r for r in manifest(SEED)}
    pairs = set()
    paths = set()
    for r in rows:
        key, view = int(r["id"]), r["view"]
        ref = expected[key]
        path = root / r["path"]
        if any(str(value) != r[k] for k, value in ref.items()):
            raise ValueError(f"Family metadata mismatch {key}")
        if view not in VIEWS or (key, view) in pairs or path in paths:
            raise ValueError(f"Unexpected or duplicate record {path}")
        if path != root / ref["split"] / view / f"f{key:04}.wav":
            raise ValueError(f"Unexpected path {path}")
        pairs.add((key, view))
        paths.add(path)
        if hashlib.sha256(path.read_bytes()).hexdigest() != r["sha256"]:
            raise ValueError(f"Checksum mismatch {path}")
        fs, data = wavfile.read(path)
        if fs != FS or data.shape != (2*FS,) or data.dtype != np.int16:
            raise ValueError(f"Invalid WAV {path}")
        if view != "clean" and np.any(data % 16):
            raise ValueError(f"Invalid quantization {path}")
        if view == "clean" and not np.array_equal(data, pcm(family(SEED, ref))):
            raise ValueError(f"Reference mismatch {path}")
    if len(pairs) != 1200*len(VIEWS) or paths != set(root.rglob("*.wav")):
        raise ValueError("Incomplete dataset or extra files")
    print(len(pairs), "verified", Counter(r["split"] for r in rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--verify-only", action="store_true")
    args = parser.parse_args()
    if not args.verify_only:
        build(args.folder)
    verify(args.folder)
