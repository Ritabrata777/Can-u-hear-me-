"""Regenerate the training-only descriptive figures with python figures/render.py."""
import csv
import hashlib
from pathlib import Path
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from scipy import signal
from scipy.io import wavfile

out = Path(__file__).resolve().parent
root = out.parent / "datasets" / "MS01"
with (root / "manifest.csv").open() as f:
    rows = [r for r in csv.DictReader(f) if r["split"] == "train"]


def load(r):
    path = root / r["path"]
    assert hashlib.sha256(path.read_bytes()).hexdigest() == r["sha256"]
    fs, x = wavfile.read(path)
    assert fs == 8000 and x.shape == (16000,)
    return x.astype(float) / 32768


def panel(title, subtitle, n=1):
    fig, axes = plt.subplots(n, 1, figsize=(11, 5.8), squeeze=False)
    fig.subplots_adjust(left=.1, right=.945, bottom=.14, top=.77, hspace=.42)
    fig.text(.065, .895, title, size=19, weight="bold")
    fig.text(.065, .825, subtitle, color="#a5bed4", size=11)
    fig.text(.94, .925, "can u hear me?   /   MS01", ha="right", color="#72cbff")
    return fig, axes[:, 0]


plt.style.use("dark_background")
plt.rcParams.update({"figure.facecolor":"#101923", "axes.facecolor":"#101923",
                     "axes.spines.top":False, "axes.spines.right":False,
                     "axes.edgecolor":"#597188", "axes.labelcolor":"#c5d7e5"})
views = ["white_00", "white_10", "colored_10", "white_20"]
colors = ["#f5bd74", "#74c5ff", "#af9aff", "#62dfbd"]
errors = {v: [] for v in views}
refs = {}
for r in rows:
    if r["view"] == "clean":
        refs[r["id"]] = load(r)
for r in rows:
    v = r["view"]
    if v in errors:
        x = refs[r["id"]]
        errors[v].append(np.sqrt(np.mean((x-load(r))**2)))
assert all(len(a) == 840 for a in errors.values())
fig, (ax,) = panel("Waveform error by noise condition",
    "Synthetic training split   /   840 matched families per condition   /   Mean of per-clip RMSE")
means = [np.mean(errors[v]) for v in views]
bars = ax.barh(["White 0 dB", "White 10 dB", "Colored 10 dB", "White 20 dB"], means, color=colors, height=.55)
ax.bar_label(bars, fmt="%.5f", padding=7)
ax.set(xlim=(0, max(means)*1.2), xlabel="RMSE relative to clean PCM (unit amplitude)")
ax.invert_yaxis()
fig.subplots_adjust(left=.18)
fig.savefig(out / "noise_error.png", dpi=160)
plt.close(fig)

examples = [next(r for r in rows if r["count"] == "3" and r["band"] == b
                 and r["view"] == "white_10") for b in ("0","1")]
ids = " and ".join(r["id"] for r in examples)
fig, axes = panel("Burst timing in two frequency bands",
    f"Synthetic training families {ids}   /   White noise at 10 dB   /   Shared power scale", 2)
for ax, r in zip(axes, examples):
    f,t,z = signal.stft(load(r), 8000, nperseg=256, noverlap=192, padded=False, boundary=None)
    img = ax.pcolormesh(t, f[:49], 20*np.log10(abs(z[:49])+1e-12), shading="auto",
                        cmap="magma", vmin=-85, vmax=-10)
    ax.set(ylabel="Hz", title="Family "+r["id"]+"   /   Band "+r["band"])
axes[-1].set_xlabel("Time (s)")
fig.colorbar(img, ax=list(axes), label="STFT magnitude (dB re 1)", pad=.025)
fig.savefig(out / "burst_timing.png", dpi=160)
plt.close(fig)

fig, (ax,) = panel("Frequency content of the same two clips",
    f"Synthetic training families {ids}   /   Welch estimate   /   512-sample Hann windows, 50% overlap")
for r, color in zip(examples, colors):
    f, p = signal.welch(load(r), 8000, nperseg=512, noverlap=256)
    ax.plot(f, 10*np.log10(p), color=color, label="Family "+r["id"]+"   /   Band "+r["band"])
ax.set(xlabel="Frequency (Hz)", ylabel="Power density (dB re 1 unit²/Hz)", xlim=(0,1500))
ax.legend(frameon=False, loc="upper right")
fig.savefig(out / "frequency.png", dpi=160)
