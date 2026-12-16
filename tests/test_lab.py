import io
import os
from collections import Counter
import numpy as np
import pytest
from scipy.io import wavfile
from fastapi.testclient import TestClient
from can_u_hear_me.api import app
from can_u_hear_me.dsp import FS, Settings, analyze, filtered, spectrum, synthetic, quality, rms
from can_u_hear_me.dataset import manifest, family, decode
from can_u_hear_me.study import features, fit, interval, run, Study
from can_u_hear_me import store
from can_u_hear_me.report import report


def test_tone_and_filter():
    x = synthetic(Settings(shape="tone", frequency=1000))
    f, a = spectrum(x, FS)
    assert f[a.argmax()] == 1000
    assert a.max() == pytest.approx(20*np.log10(.35))
    assert rms(filtered(x, FS, Settings(cutoff=200))) < rms(x)*.05
    assert quality(x, x)["exact"]
    assert quality(np.zeros(4), np.ones(4))["snr"] is None
    with pytest.raises(ValueError):
        Settings(mode="bandpass", lower=600, cutoff=500)


def test_plot_reproducibility():
    c = Settings(shape="chirp")
    assert analyze(c) == analyze(c)
    with pytest.raises(ValueError):
        analyze(c, np.full(300, np.nan))


def test_balanced_groups():
    rows = manifest(1729)
    assert rows == manifest(1729)
    assert len({r["id"] for r in rows}) == 1200
    counts = Counter((r["count"],r["band"],r["split"]) for r in rows)
    assert len(counts) == 18
    for (_, _, split), n in counts.items():
        assert n == (140 if split == "train" else 30)
    x = family(1729, rows[0])
    assert rms(x) == pytest.approx(.12)
    assert features(x)["bins"].shape == (40,)
    assert features(x)["spectrum"].shape == (2580,)


def test_known_predictions():
    y = np.tile([0, 1], 60)
    masks = [np.arange(120)//40 == i for i in range(3)]
    result = fit(y[:, None], y, masks, 10)
    assert result["matrix"] == [[20, 0], [0, 20]]
    assert interval(y, y, 1-y, 1729) == [1., 1., 1.]


def wav():
    b = io.BytesIO()
    wavfile.write(b, FS, np.zeros((800, 2), dtype=np.int16))
    return b.getvalue()


def test_upload(tmp_path, monkeypatch):
    monkeypatch.setenv("CAN_U_HEAR_ME_DATA", str(tmp_path))
    with pytest.raises(ValueError):
        decode(wav()[:-50])
    with TestClient(app) as client:
        path = "/api/v1/datasets/import?consent=research&expires="
        headers = {"Content-Type":"audio/wav","X-Consent-Reference":"study_001"}
        assert client.post(path+"2000-01-01", headers=headers, content=wav()).status_code == 403
        response = client.post(path+"2099-01-01", headers=headers, content=wav())
        assert response.status_code == 200
        assert response.json()["metrics"] is None
        assert not store.read()
        assert client.post("/api/v1/runs", json={"file":"x.wav"}).status_code == 422
        assert client.post("/api/v1/analyses", headers={"Origin":"https://example.org"}, json={}).status_code == 403


def test_ledger(tmp_path, monkeypatch):
    monkeypatch.setenv("CAN_U_HEAR_ME_DATA", str(tmp_path))
    store.init()
    uid = store.reserve({})
    assert uid and store.reserve({}) is None
    assert store.update(uid, "cancelled", 0)
    assert not store.update(uid, "succeeded", 100, {})
    other = store.reserve({})
    store.init()
    assert store.read(other)[0]["state"] == "failed"


@pytest.mark.skipif(os.getenv("FULL_STUDY") != "1", reason="opt-in CPU study")
def test_complete_study():
    result = run(Study(), lambda _: None)
    assert len(result["scores"]["band"]["bins"]["predictions"]) == 180
    assert "data:image/png;base64," in report("fixture", result)
