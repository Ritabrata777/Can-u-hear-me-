"""Experimental vibration-event DSP & baseline calibration engine.

Processes uniform discrete frames (FS_KNOCK = 200 Hz, 5 ms bins) aggregated
from sparse HID relative displacement packets (dx, dy) or labeled Simulation
Mode waveforms.

Strictly separates vibration/impulse detection from intentional cursor movement
and never presents simulated waveforms as real hardware measurements.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
import math
from typing import Literal
import numpy as np
from .hardware import RawMotionPacket

FS_KNOCK = 200.0
FRAME_MS = 1000.0 / FS_KNOCK  # 5.0 ms

DetectionState = Literal[
    "unsupported_hardware",
    "waiting_for_baseline",
    "calibrating",
    "monitoring",
    "possible_vibration",
    "detected_event",
    "no_measurable_vibration",
    "insufficient_signal_quality",
]


@dataclass(frozen=True)
class MotionFrame:
    t_ms: float
    dx: float
    dy: float
    energy: float  # max(|net|, path_len) in HID counts per 5 ms bin


@dataclass(frozen=True)
class CalibrationProfile:
    sample_rate_hz: float
    frame_count: int
    noise_floor_rms: float
    baseline_median: float
    baseline_mad: float
    threshold: float
    quality_ok: bool
    quality_reason: str


@dataclass(frozen=True)
class KnockEvent:
    id: int
    timestamp_ms: float
    peak_amplitude: float
    duration_ms: float
    energy: float
    active_frames: int
    drift_ratio: float
    classification: Literal["possible_vibration", "detected_event"]
    source_mode: Literal["real", "simulation"]


@dataclass
class EngineSnapshot:
    state: DetectionState
    status_detail: str
    calibration: CalibrationProfile | None
    events: list[KnockEvent]
    suppressed_movements: int
    latest_frames: list[MotionFrame]
    total_monitored_ms: float


def packets_to_frames(
    packets: list[RawMotionPacket],
    start_ns: int,
    end_ns: int,
    fs_hz: float = FS_KNOCK,
) -> list[MotionFrame]:
    """Bin sparse timestamped HID packets onto a uniform discrete time grid."""
    if end_ns <= start_ns:
        return []
    step_ns = int(1_000_000_000 / fs_hz)
    n_frames = max(1, int((end_ns - start_ns) // step_ns))
    dx_bins = np.zeros(n_frames, dtype=float)
    dy_bins = np.zeros(n_frames, dtype=float)
    path_bins = np.zeros(n_frames, dtype=float)

    for pkt in packets:
        idx = int((pkt.t_ns - start_ns) // step_ns)
        if 0 <= idx < n_frames:
            dx_bins[idx] += pkt.dx
            dy_bins[idx] += pkt.dy
            path_bins[idx] += math.hypot(pkt.dx, pkt.dy)

    frames: list[MotionFrame] = []
    frame_ms = 1000.0 / fs_hz
    for i in range(n_frames):
        net = math.hypot(float(dx_bins[i]), float(dy_bins[i]))
        frames.append(
            MotionFrame(
                t_ms=(start_ns / 1e6) + i * frame_ms,
                dx=float(dx_bins[i]),
                dy=float(dy_bins[i]),
                energy=max(net, float(path_bins[i])),
            )
        )
    return frames


def calibrate_baseline(
    frames: list[MotionFrame],
    sensitivity_sigma: float = 4.5,
    min_threshold: float = 0.9,
    fs_hz: float = FS_KNOCK,
) -> CalibrationProfile:
    """Estimate background noise floor and adaptive threshold from quiet frames."""
    if len(frames) < 40:
        return CalibrationProfile(
            sample_rate_hz=fs_hz,
            frame_count=len(frames),
            noise_floor_rms=0.0,
            baseline_median=0.0,
            baseline_mad=0.0,
            threshold=min_threshold,
            quality_ok=False,
            quality_reason="Insufficient calibration samples (< 40 frames).",
        )

    vals = np.array([f.energy for f in frames], dtype=float)
    rms_val = float(np.sqrt(np.mean(vals**2)))
    med = float(np.median(vals))
    mad = float(1.4826 * np.median(np.abs(vals - med)))
    active_frac = float(np.mean(vals > 2.5))

    if rms_val > 3.5 or active_frac > 0.15:
        return CalibrationProfile(
            sample_rate_hz=fs_hz,
            frame_count=len(frames),
            noise_floor_rms=round(rms_val, 4),
            baseline_median=round(med, 4),
            baseline_mad=round(mad, 4),
            threshold=min_threshold,
            quality_ok=False,
            quality_reason=(
                "Unstable baseline (continuous cursor motion or excessive noise during calibration). Hold the mouse completely still and recalibrate."
            ),
        )

    threshold = max(min_threshold, med + sensitivity_sigma * max(mad, 0.25))
    return CalibrationProfile(
        sample_rate_hz=fs_hz,
        frame_count=len(frames),
        noise_floor_rms=round(rms_val, 4),
        baseline_median=round(med, 4),
        baseline_mad=round(mad, 4),
        threshold=round(threshold, 4),
        quality_ok=True,
        quality_reason="Stable baseline established.",
    )


class KnockDetector:
    """Stateful streaming calibration and vibration-event detector."""

    def __init__(
        self,
        source_mode: Literal["real", "simulation"] = "real",
        fs_hz: float = FS_KNOCK,
        calibration_frames_required: int = 400,  # 2.0 s at 200 Hz
        sensitivity_sigma: float = 4.5,
        min_threshold: float = 0.9,
        max_history: int = 200,
    ) -> None:
        self.source_mode = source_mode
        self.fs_hz = fs_hz
        self.frame_ms = 1000.0 / fs_hz
        self.calibration_frames_required = calibration_frames_required
        self.sensitivity_sigma = sensitivity_sigma
        self.min_threshold = min_threshold

        self.state: DetectionState = "waiting_for_baseline"
        self.status_detail = "Ready for quiet desk baseline calibration."
        self.calibration: CalibrationProfile | None = None
        self._cal_buffer: list[MotionFrame] = []
        self._history: list[MotionFrame] = []
        self._max_history = max_history
        self._events: list[KnockEvent] = []
        self._event_seq = 0
        self._suppressed_movements = 0
        self._monitored_ms = 0.0
        self._last_event_hold_ms = 0.0

        # Active segmentation state
        self._seg_frames: list[MotionFrame] = []
        self._gap_frames = 0
        self._cooldown_frames = 0
        self._hangover_max_frames = 6  # 30 ms gap tolerance within one knock
        self._cooldown_max_frames = 16  # 80 ms refractory window after confirmed event

    def reset(self) -> None:
        self.state = "waiting_for_baseline"
        self.status_detail = "Reset. Ready for baseline calibration."
        self.calibration = None
        self._cal_buffer.clear()
        self._history.clear()
        self._events.clear()
        self._event_seq = 0
        self._suppressed_movements = 0
        self._monitored_ms = 0.0
        self._last_event_hold_ms = 0.0
        self._seg_frames.clear()
        self._gap_frames = 0
        self._cooldown_frames = 0

    def start_calibration(self) -> None:
        self._cal_buffer.clear()
        self._seg_frames.clear()
        self._gap_frames = 0
        self._cooldown_frames = 0
        self.calibration = None
        self.state = "calibrating"
        self.status_detail = "Keep mouse untouched on desk while estimating noise floor..."

    def process(self, frames: list[MotionFrame]) -> EngineSnapshot:
        if not frames:
            return self.snapshot()

        for frame in frames:
            self._history.append(frame)
            if len(self._history) > self._max_history:
                self._history.pop(0)

            if self.state == "calibrating":
                self._cal_buffer.append(frame)
                if len(self._cal_buffer) >= self.calibration_frames_required:
                    profile = calibrate_baseline(
                        self._cal_buffer,
                        sensitivity_sigma=self.sensitivity_sigma,
                        min_threshold=self.min_threshold,
                        fs_hz=self.fs_hz,
                    )
                    self.calibration = profile
                    self._cal_buffer.clear()
                    if profile.quality_ok:
                        self.state = "monitoring"
                        self.status_detail = (
                            f"Calibrated (noise floor {profile.noise_floor_rms:.3f}, threshold {profile.threshold:.2f}). Monitoring for surface vibrations."
                        )
                    else:
                        self.state = "insufficient_signal_quality"
                        self.status_detail = profile.quality_reason
                continue

            if self.calibration is None or not self.calibration.quality_ok:
                continue

            self._monitored_ms += self.frame_ms
            if self._last_event_hold_ms > 0:
                self._last_event_hold_ms = max(0.0, self._last_event_hold_ms - self.frame_ms)

            if self._cooldown_frames > 0:
                self._cooldown_frames -= 1
                continue

            thresh = self.calibration.threshold
            if frame.energy >= thresh:
                self._seg_frames.append(frame)
                self._gap_frames = 0
                if len(self._seg_frames) * self.frame_ms > 450.0:
                    # Prolonged motion (>450 ms) is evaluated immediately as movement/saturation.
                    self._finalize_segment()
            elif self._seg_frames:
                if frame.energy >= thresh * 0.6:
                    self._seg_frames.append(frame)
                    self._gap_frames = 0
                else:
                    self._gap_frames += 1
                    if self._gap_frames >= self._hangover_max_frames:
                        self._finalize_segment()

        if self._seg_frames and self._last_event_hold_ms <= 0:
            self.state = "possible_vibration"
            self.status_detail = "Evaluating candidate vibration transient..."
        elif self._last_event_hold_ms <= 0 and self.state in (
            "monitoring",
            "possible_vibration",
            "detected_event",
            "no_measurable_vibration",
        ):
            if self._monitored_ms >= 2000.0 and len(self._events) == 0:
                self.state = "no_measurable_vibration"
                self.status_detail = (
                    "No measurable vibration detected above baseline threshold."
                )
            else:
                self.state = "monitoring"
                self.status_detail = "Monitoring calibrated sensor baseline."

        return self.snapshot()

    def _finalize_segment(self) -> None:
        seg = self._seg_frames
        self._seg_frames = []
        self._gap_frames = 0
        if not seg or self.calibration is None:
            return

        active = [f for f in seg if f.energy >= self.calibration.threshold * 0.6]
        if not active:
            return

        duration_ms = max(self.frame_ms, len(seg) * self.frame_ms)
        peak_amp = max(f.energy for f in seg)
        energy = sum(f.energy**2 for f in seg)
        net_dx = sum(f.dx for f in seg)
        net_dy = sum(f.dy for f in seg)
        net_disp = math.hypot(net_dx, net_dy)
        total_path = sum(f.energy for f in seg)
        drift_ratio = net_disp / max(total_path, 1e-9)

        # Reject intentional cursor sweeps (coherent directional motion or prolonged glide)
        if duration_ms > 340.0 or (drift_ratio >= 0.72 and (net_disp > 10.0 or duration_ms > 240.0)):
            self._suppressed_movements += 1
            self.status_detail = (
                "Ordinary cursor movement suppressed (high directional drift or prolonged motion)."
            )
            return

        # Single-frame isolated 1-count tick is flagged only as possible vibration, not confirmed
        strong_impulse = peak_amp >= max(2.0, self.calibration.threshold * 1.5)
        if len(active) == 1 and not strong_impulse:
            self._event_seq += 1
            evt = KnockEvent(
                id=self._event_seq,
                timestamp_ms=round(seg[0].t_ms, 1),
                peak_amplitude=round(peak_amp, 3),
                duration_ms=round(duration_ms, 1),
                energy=round(energy, 3),
                active_frames=len(active),
                drift_ratio=round(drift_ratio, 3),
                classification="possible_vibration",
                source_mode=self.source_mode,
            )
            self._events = [*self._events[-49:], evt]
            self.state = "possible_vibration"
            self.status_detail = "Marginal single-frame fluctuation observed."
            self._last_event_hold_ms = 900.0
            return

        self._event_seq += 1
        evt = KnockEvent(
            id=self._event_seq,
            timestamp_ms=round(seg[0].t_ms, 1),
            peak_amplitude=round(peak_amp, 3),
            duration_ms=round(duration_ms, 1),
            energy=round(energy, 3),
            active_frames=len(active),
            drift_ratio=round(drift_ratio, 3),
            classification="detected_event",
            source_mode=self.source_mode,
        )
        self._events = [*self._events[-49:], evt]
        self.state = "detected_event"
        self.status_detail = (
            f"Detected experimental vibration event (peak {evt.peak_amplitude:.2f} counts, {evt.duration_ms:.0f} ms)."
        )
        self._last_event_hold_ms = 1200.0
        self._cooldown_frames = self._cooldown_max_frames

    def snapshot(self) -> EngineSnapshot:
        return EngineSnapshot(
            state=self.state,
            status_detail=self.status_detail,
            calibration=self.calibration,
            events=list(self._events),
            suppressed_movements=self._suppressed_movements,
            latest_frames=list(self._history),
            total_monitored_ms=round(self._monitored_ms, 1),
        )


def generate_simulated_packets(
    kind: Literal["quiet", "gentle_knock", "repeated_knocks", "mouse_movement", "noise_spike"],
    duration_s: float = 1.2,
    seed: int = 1729,
    start_ns: int = 0,
    surface_gain: float = 1.0,
) -> tuple[list[RawMotionPacket], list[float]]:
    """Generate clearly-labeled illustrative synthetic HID packets for Simulation Mode & testing.

    Returns `(packets, true_event_times_ms)`.
    """
    rng = np.random.default_rng(seed)
    fs = 200.0
    n = int(round(duration_s * fs))
    t = np.arange(n) / fs
    dx = np.zeros(n, dtype=float)
    dy = np.zeros(n, dtype=float)
    true_times_ms: list[float] = []

    if kind == "quiet":
        # Low-probability occasional +/-1 sensor jitter (or zero)
        pass
    elif kind == "gentle_knock":
        center = 0.35
        true_times_ms.append((start_ns / 1e6) + center * 1000.0)
        env = np.where((t >= center) & (t <= center + 0.14), np.exp(-(t - center) / 0.045), 0.0)
        osc = np.sin(2 * np.pi * 38.0 * (t - center))
        dx += 3.2 * surface_gain * env * osc
        dy += 2.1 * surface_gain * env * np.cos(2 * np.pi * 41.0 * (t - center))
    elif kind == "repeated_knocks":
        for center in (0.20, 0.55, 0.90):
            true_times_ms.append((start_ns / 1e6) + center * 1000.0)
            env = np.where((t >= center) & (t <= center + 0.12), np.exp(-(t - center) / 0.04), 0.0)
            dx += 3.4 * surface_gain * env * np.sin(2 * np.pi * 36.0 * (t - center))
            dy += 1.9 * surface_gain * env * np.cos(2 * np.pi * 44.0 * (t - center))
    elif kind == "mouse_movement":
        # Sustained intentional sweep across 450 ms
        mask = (t >= 0.25) & (t <= 0.70)
        dx[mask] = 7.0 + rng.normal(0, 0.8, size=int(np.sum(mask)))
        dy[mask] = 3.5 + rng.normal(0, 0.5, size=int(np.sum(mask)))
    elif kind == "noise_spike":
        # Single-sample 1-count glitch
        idx = int(0.4 * fs)
        if idx < n:
            dx[idx] = 1.0

    packets: list[RawMotionPacket] = []
    step_ns = int(1_000_000_000 / fs)
    for i in range(n):
        ix = int(np.rint(dx[i]))
        iy = int(np.rint(dy[i]))
        if ix != 0 or iy != 0:
            packets.append(RawMotionPacket(t_ns=start_ns + i * step_ns, dx=ix, dy=iy))
    return packets, true_times_ms


def snapshot_to_dict(snap: EngineSnapshot) -> dict:
    return {
        "state": snap.state,
        "status_detail": snap.status_detail,
        "calibration": asdict(snap.calibration) if snap.calibration else None,
        "events": [asdict(e) for e in snap.events],
        "suppressed_movements": snap.suppressed_movements,
        "latest_frames": [asdict(f) for f in snap.latest_frames],
        "total_monitored_ms": snap.total_monitored_ms,
    }
