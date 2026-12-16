"""Synthetic family manifests and bounded in-memory WAV validation."""
import io
import wave
import struct
import numpy as np
from scipy.io import wavfile
from .dsp import FS, rms

LIMIT = 20 * 1024 * 1024


def decode(raw: bytes) -> tuple[int, np.ndarray]:
    if len(raw) > LIMIT:
        raise ValueError("File exceeds 20 MiB")
    try:
        with wave.open(io.BytesIO(raw), "rb") as stream:
            fs, n, channels, width = (stream.getframerate(), stream.getnframes(),
                                      stream.getnchannels(), stream.getsampwidth())
            if not (8000 <= fs <= 48000 and 256 <= n <= 60*fs and
                    channels in (1, 2) and width in (1, 2, 3, 4)):
                raise ValueError
            data = stream.readframes(n)
            if len(data) != n * channels * width:
                raise ValueError
            # Rewrap only validated PCM frames to discard ancillary metadata.
            buf = io.BytesIO()
            with wave.open(buf, "wb") as dst:
                dst.setparams(stream.getparams())
                dst.writeframes(data)
            buf.seek(0)
            _, a = wavfile.read(buf)
    except (wave.Error, EOFError, ValueError, OverflowError, struct.error, RuntimeError) as exc:
        raise ValueError("Expected valid mono/stereo integer PCM WAV, 8–48 kHz, 256 samples to 60 s") from exc
    x = a.astype(float)
    x = (x - 128)/128 if width == 1 else x / 2**(8*a.itemsize-1)
    return fs, x.mean(axis=1) if channels == 2 else x


def manifest(seed: int) -> list[dict]:
    rng = np.random.default_rng([seed, 0])
    rows = []
    for count in (1, 2, 3):
        for band in (0, 1):
            for pos, i in enumerate(rng.permutation(200)):
                key = (count-1)*400 + band*200 + int(i)
                rows.append(dict(id=key, count=count, band=band,
                                 split="train" if pos < 140 else "validation" if pos < 170 else "test"))
    return rows


def family(seed: int, row: dict) -> np.ndarray:
    rng = np.random.default_rng([seed, 1, row["id"]])
    t = np.arange(2*FS) / FS
    freq = rng.uniform(300, 500) + 600*row["band"]
    centers = (np.arange(row["count"]) + .5) * 2 / row["count"]
    env = sum(rng.uniform(.75, 1.25)*np.exp(-((t-c-rng.uniform(-.1, .1))/.105)**2)
              for c in centers)
    x = env * np.sin(2*np.pi*freq*t + rng.uniform(0, 2*np.pi))
    return x * (.12/rms(x))
