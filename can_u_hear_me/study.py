"""Paired experiments on generated families only."""
from typing import Callable, Literal
import hashlib
import json
import platform
from importlib.metadata import version
from pathlib import Path
import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import ExtraTreesClassifier
from sklearn.dummy import DummyClassifier
from sklearn.metrics import balanced_accuracy_score, confusion_matrix, f1_score, log_loss
from threadpoolctl import threadpool_limits
from .dataset import manifest, family
from .dsp import FS, observe, stft


class Study(BaseModel):
    model_config = ConfigDict(extra="forbid")
    seed: int = Field(1729, ge=0, le=2**31-1)
    snr: Literal[0, 10, 20] = 10
    noise: Literal["white", "colored"] = "white"
    bits: int = Field(12, ge=3, le=16)


def features(x: np.ndarray) -> dict:
    _, _, power = stft(x, FS)
    # Keep temporal structure with 20 pooled slices.
    spec = np.stack([p.mean(axis=1) for p in np.array_split(power, 20, axis=1)])
    bins = np.sqrt(np.mean(x.reshape(-1, 400)**2, axis=1))
    return {"spectrum": np.log10(spec.ravel()+1e-12), "bins": bins,
            "global": np.array([np.sqrt(np.mean(x*x))])}


def interval(y: np.ndarray, left: np.ndarray, right: np.ndarray, seed: int) -> list:
    rng = np.random.default_rng([seed, 3])
    d = (left == y).astype(float) - (right == y).astype(float)
    # Test rows are ordered in six equal joint strata.
    draws = np.mean([rng.choice(part, (2000, len(part))).mean(axis=1)
                     for part in np.split(d, 6)], axis=0)
    return [float(d.mean()), *np.quantile(draws, [.025, .975]).tolist()]


def fit(X: np.ndarray, labels: np.ndarray, masks: list, seed: int) -> dict:
    train, val, test = masks
    y = labels[test]
    curve, candidates = [], []
    for strength in (.1, 1., 10.):
        model = make_pipeline(StandardScaler(), LogisticRegression(C=strength, max_iter=2000))
        model.fit(X[train], labels[train])
        loss = log_loss(labels[val], model.predict_proba(X[val]))
        curve.append([strength, float(loss)])
        candidates.append(model)
    best = int(np.argmin([v for _, v in curve]))
    chosen = candidates[best]
    tree = ExtraTreesClassifier(n_estimators=64, random_state=seed, n_jobs=1)
    tree.fit(X[train], labels[train])
    dummy = DummyClassifier(strategy="prior").fit(X[train], labels[train])
    shuffle = make_pipeline(StandardScaler(), LogisticRegression(C=curve[best][0], max_iter=2000))
    shuffle.fit(X[train], np.random.default_rng([seed, 4]).permutation(labels[train]))
    pred = chosen.predict(X[test])
    return dict(accuracy=float(balanced_accuracy_score(y, pred)),
                f1=float(f1_score(y, pred, average="macro")),
                loss=float(log_loss(y, chosen.predict_proba(X[test]))),
                matrix=confusion_matrix(y, pred).tolist(), predictions=pred.tolist(),
                curve=curve, C=curve[best][0],
                tree=float(balanced_accuracy_score(y, tree.predict(X[test]))),
                dummy=float(balanced_accuracy_score(y, dummy.predict(X[test]))),
                shuffled=float(balanced_accuracy_score(y, shuffle.predict(X[test]))))


def provenance() -> dict:
    digest = hashlib.sha256()
    for path in sorted(Path(__file__).parent.glob("*.py")):
        digest.update(path.name.encode() + path.read_bytes())
    return dict(python=platform.python_version(), platform=platform.platform(),
                source_sha256=digest.hexdigest(),
                versions={p: version(p) for p in ("numpy", "scipy", "scikit-learn",
                          "threadpoolctl", "fastapi", "matplotlib", "pydantic")})


def run(c: Study, progress: Callable[[int], None]) -> dict:
    rows = manifest(c.seed)
    masks = [np.array([r["split"] == split for r in rows])
             for split in ("train", "validation", "test")]
    data, clips = [], []
    for i, row in enumerate(rows):
        x = family(c.seed, row)
        y, clip = observe(x, np.random.default_rng([c.seed, 2, row["id"]]),
                          c.snr, c.noise, c.bits)
        data.append(features(y))
        clips.append(clip)
        if i % 60 == 0:
            progress(i//20)
    scores, comparisons = {}, {}
    with threadpool_limits(limits=1):
        for task in ("count", "band"):
            labels = np.array([r[task] for r in rows])
            scores[task] = result = {}
            for name in data[0]:
                X = np.stack([d[name] for d in data])
                result[name] = fit(X, labels, masks, c.seed)
                progress(60 + 6*sum(map(len, scores.values())))
            comparisons[task] = interval(labels[masks[2]], np.array(result["bins"]["predictions"]),
                                         np.array(result["spectrum"]["predictions"]), c.seed)
    return dict(config=c.model_dump(), source="simulation", scores=scores, comparisons=comparisons,
                manifest=rows, split_sha256=hashlib.sha256(json.dumps(rows, sort_keys=True).encode()).hexdigest(),
                environment=provenance(), clipped_fraction=float(np.mean(clips)))
