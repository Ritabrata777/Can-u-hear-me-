"""Optional offline dataset export. Creates a fresh directory without overwriting files."""
import argparse
import json
from pathlib import Path
import numpy as np
from .dataset import manifest, family
from .dsp import FS, observe
from .study import Study, provenance


def export(folder: Path, c: Study) -> None:
    rows = manifest(c.seed)
    folder.mkdir(parents=True, exist_ok=False)
    arrays = [np.lib.format.open_memmap(folder / name, mode="w+", dtype="float64",
                                        shape=(len(rows), 2*FS))
              for name in ("clean.npy", "observed.npy")]
    for i, row in enumerate(rows):
        x = family(c.seed, row)
        y, clip = observe(x, np.random.default_rng([c.seed, 2, row["id"]]), c.snr, c.noise, c.bits)
        arrays[0][i], arrays[1][i] = x, y
        row.update(index=i, clipped_fraction=clip)
    for a in arrays:
        a.flush()
    meta = dict(config=c.model_dump(), fs=FS, source="simulation", environment=provenance(), rows=rows)
    (folder / "manifest.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--seed", type=int, default=1729)
    parser.add_argument("--snr", type=int, choices=[0, 10, 20], default=10)
    parser.add_argument("--noise", choices=["white", "colored"], default="white")
    parser.add_argument("--bits", type=int, default=12)
    args = vars(parser.parse_args())
    export(args.pop("folder"), Study(**args))
