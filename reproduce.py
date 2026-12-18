"""Rebuild the three synthetic reference runs from the repository root."""
import json
from pathlib import Path

from can_u_hear_me.study import Study, run


def main():
    records = []
    for seed in (1729, 1730, 1731):
        result = run(Study(seed=seed, noise="white", snr=10, bits=12), lambda _: None)
        for scores in result["scores"].values():
            for metrics in scores.values():
                del metrics["predictions"]
        del result["manifest"]
        records.append(result)
        print(seed, result["comparisons"], flush=True)
    Path(__file__).with_name("benchmark.json").write_text(
        json.dumps(records, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
