"""Numerical operations use full resolution. Display data is reduced separately."""
from typing import Literal
import numpy as np
from scipy import signal
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Settings(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    seed: int = Field(1729, ge=0, le=2**31 - 1)
    shape: Literal["burst", "tone", "chirp", "square"] = "burst"
    frequency: float = Field(1050, ge=20, le=3500)
    snr: float = Field(10, ge=-10, le=60)
    noise: Literal["white", "colored"] = "white"
    bits: int = Field(12, ge=3, le=16)
    mode: Literal["lowpass", "highpass", "bandpass", "off"] = "lowpass"
    cutoff: float = Field(1500, ge=10, le=3900)
    lower: float = Field(200, ge=1, le=3800)
    normalize: bool = False

    @model_validator(mode="after")
    def check_band(self) -> "Settings":
        if self.mode == "bandpass" and self.lower >= self.cutoff:
            raise ValueError("Lower edge must be below upper edge")
        return self


FS = 8000


def rms(x: np.ndarray) -> float:
    return float(np.sqrt(np.mean(x**2)))


def synthetic(c: Settings) -> np.ndarray:
    t = np.arange(2 * FS) / FS
    x = np.sin(2 * np.pi * c.frequency * t)
    if c.shape == "burst":
        x *= sum(np.exp(-((t - k) / .12)**2) for k in (.45, 1.35))
    elif c.shape == "chirp":
        x = signal.chirp(t, 40, 2, c.frequency)
    elif c.shape == "square":
        x = np.where(x >= 0, 1., -1.)
    return .35 * x


def observe(x: np.ndarray, rng: np.random.Generator, snr: float,
            noise: str, bits: int) -> tuple[np.ndarray, float]:
    n = rng.standard_normal(len(x))
    if noise == "colored":
        n = signal.lfilter([1.], [1., -.85], n)
    y = x + n * (rms(x) / rms(n)) * 10**(-snr / 20)
    levels = 2**(bits - 1)
    codes = np.rint(y * levels)
    clipped = np.mean((codes < -levels) | (codes >= levels))
    return np.clip(codes, -levels, levels - 1) / levels, float(clipped)


def filtered(x: np.ndarray, fs: int, c: Settings) -> np.ndarray:
    if c.mode == "off":
        return x.copy()
    edge = [c.lower, c.cutoff] if c.mode == "bandpass" else c.cutoff
    sos = signal.butter(4, edge, btype=c.mode, output="sos", fs=fs)
    return signal.sosfiltfilt(sos, x)


def quality(ref: np.ndarray, y: np.ndarray) -> dict:
    err, base = rms(ref - y), rms(ref)
    return {"rmse": err, "snr": float(20*np.log10(base/err)) if base and err else None,
            "exact": err == 0}


def spectrum(x: np.ndarray, fs: int) -> tuple[np.ndarray, np.ndarray]:
    win = signal.windows.hann(len(x), sym=False)
    a = np.abs(np.fft.rfft(x * win)) / win.sum()
    a[1:1 + (len(x)-1)//2] *= 2
    return np.fft.rfftfreq(len(x), 1/fs), 20*np.log10(np.maximum(a, 1e-6))


def stft(x: np.ndarray, fs: int) -> tuple:
    f, t, z = signal.stft(x, fs, window="hann", nperseg=256, noverlap=192,
                          boundary=None, padded=False, scaling="spectrum")
    return f, t, np.abs(z)**2


def analyze(c: Settings, audio: np.ndarray | None = None, fs: int = FS) -> dict:
    metrics = None
    if audio is None:
        ref = synthetic(c)
        x, clip = observe(ref, np.random.default_rng(c.seed), c.snr, c.noise, c.bits)
    else:
        x = audio
    if len(x) < 256 or not np.isfinite(x).all():
        raise ValueError("Need at least 256 finite samples")
    y = filtered(x, fs, c)
    if audio is None:
        metrics = {"before": quality(ref, x), "after": quality(ref, y), "clip": clip}
    gain = max(np.max(abs(x)), np.max(abs(y)), 1e-12) if c.normalize else 1.
    # Show a contiguous interval to preserve cycles, never decimate for the FFT.
    count = min(len(x), int(.025 * fs))
    start = max(0, min(len(x)-count, int(np.argmax(abs(x))) - count//2))
    wave = [[i*1000/fs, x[i]/gain, y[i]/gain] for i in range(start, start+count)]
    f, a = spectrum(x, fs)
    _, b = spectrum(y, fs)
    # Peak hold per frequency bucket, shared axes for both traces.
    step = max(1, int(np.ceil(len(f)/900)))
    idx = np.arange(0, len(f), step)
    fft = np.stack((f[idx], np.maximum.reduceat(a, idx), np.maximum.reduceat(b, idx)), 1)
    # Bound the STFT working set for long imports.
    _, times, power = stft(y[:fs*10], fs)
    grid = np.maximum.reduceat(power, np.arange(0, len(times), max(1, int(np.ceil(len(times)/500)))), axis=1)
    return {"fs": fs, "seconds": len(x)/fs, "wave": wave, "fft": fft.tolist(),
            "peak": float(f[np.argmax(b)]) if np.any(y) else None, "metrics": metrics,
            "grid": np.round(10*np.log10(np.maximum(grid, 1e-12)), 1).tolist(),
            "end": float(times[-1]), "source": "synthetic" if metrics else "consented WAV"}
