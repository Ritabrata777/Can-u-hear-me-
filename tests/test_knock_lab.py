"""Automated tests and controlled DSP evaluation for CUHM Knock Detection Lab."""

from __future__ import annotations

import statistics
from fastapi.testclient import TestClient

from can_u_hear_me.api import app
from can_u_hear_me.hardware import (
    MouseDeviceInfo,
    RawMotionPacket,
    SamplingStats,
    classify_hid_mouse,
)
from can_u_hear_me.knock_dsp import (
    FS_KNOCK,
    KnockDetector,
    generate_simulated_packets,
    packets_to_frames,
)
from can_u_hear_me.knock_routes import KnockLabManager


class MockHardwareBackend:
    """Deterministic fake hardware backend for testing disconnect & real-mode guards."""

    platform_supported = True
    platform_note = "Mock hardware backend"

    def __init__(self, compatible: bool = True) -> None:
        self.compatible = compatible
        self.connected = True
        self.started = False
        self.packets: list[RawMotionPacket] = []

    def enumerate_devices(self) -> list[MouseDeviceInfo]:
        return [
            MouseDeviceInfo(
                id="rawmouse:mock1",
                name="Mock External Optical Mouse (VID:046D PID:C077)",
                interface_path=r"\\?\HID#VID_046D&PID_C077#mock",
                vendor_id="046D",
                product_id="C077",
                buttons=5,
                reported_sample_rate_hz=1000 if self.compatible else 0,
                compatibility="compatible" if self.compatible else "unsupported",
                compatibility_reason="Mock compatibility",
                is_external_candidate=self.compatible,
            )
        ]

    def start(self, device_id: str) -> None:
        self.started = True
        self.connected = True

    def stop(self) -> None:
        self.started = False
        self.packets.clear()

    def drain(self) -> list[RawMotionPacket]:
        out = list(self.packets)
        self.packets.clear()
        return out

    def stats(self) -> SamplingStats:
        return SamplingStats(
            packet_count=len(self.packets),
            min_dt_ms=1.0,
            median_dt_ms=1.0,
            estimated_hz=1000.0,
            dropped_absolute_packets=0,
            connected=self.connected,
        )


def _calibrated_detector() -> KnockDetector:
    det = KnockDetector(source_mode="simulation", calibration_frames_required=200)
    det.start_calibration()
    cal_frames = packets_to_frames([], 0, 1_000_000_000, fs_hz=FS_KNOCK)
    snap = det.process(cal_frames)
    assert snap.calibration is not None and snap.calibration.quality_ok
    assert snap.state == "monitoring"
    return det


def test_device_classification():
    compat, _, ext, vid, pid, _ = classify_hid_mouse(
        r"\\?\HID#VID_046D&PID_C077&MI_00#7&123", buttons=5, sample_rate=1000
    )
    assert compat == "compatible" and ext and vid == "046D" and pid == "C077"

    tp_compat, _, tp_ext, _, _, _ = classify_hid_mouse(
        r"\\?\HID#SYNA2BA6&Col01#4&b06f80b&0&0000", buttons=0, sample_rate=0
    )
    assert tp_compat == "unsupported" and not tp_ext


def test_baseline_quiet_and_no_measurable_vibration():
    det = _calibrated_detector()
    quiet = packets_to_frames([], 1_000_000_000, 3_500_000_000, fs_hz=FS_KNOCK)
    snap = det.process(quiet)
    assert snap.state == "no_measurable_vibration"
    assert snap.events == []


def test_gentle_knock_and_repeated_knocks_and_surfaces():
    for gain in (0.65, 1.0, 1.4):  # damped mat, wood, stiff glass
        det = _calibrated_detector()
        pkts, _ = generate_simulated_packets(
            "gentle_knock", duration_s=1.2, start_ns=1_000_000_000, surface_gain=gain
        )
        frames = packets_to_frames(pkts, 1_000_000_000, 2_200_000_000, fs_hz=FS_KNOCK)
        snap = det.process(frames)
        confirmed = [e for e in snap.events if e.classification == "detected_event"]
        assert len(confirmed) == 1, f"Failed gentle knock at surface_gain={gain}"

    det_rep = _calibrated_detector()
    pkts_rep, _ = generate_simulated_packets(
        "repeated_knocks", duration_s=1.5, start_ns=1_000_000_000
    )
    frames_rep = packets_to_frames(pkts_rep, 1_000_000_000, 2_500_000_000, fs_hz=FS_KNOCK)
    snap_rep = det_rep.process(frames_rep)
    confirmed_rep = [e for e in snap_rep.events if e.classification == "detected_event"]
    assert len(confirmed_rep) == 3


def test_ordinary_mouse_movement_and_noise_spike_suppression():
    det = _calibrated_detector()
    move_pkts, _ = generate_simulated_packets(
        "mouse_movement", duration_s=1.2, start_ns=1_000_000_000
    )
    snap_move = det.process(
        packets_to_frames(move_pkts, 1_000_000_000, 2_200_000_000, fs_hz=FS_KNOCK)
    )
    confirmed_move = [e for e in snap_move.events if e.classification == "detected_event"]
    assert confirmed_move == []
    assert snap_move.suppressed_movements >= 1

    spike_pkts, _ = generate_simulated_packets(
        "noise_spike", duration_s=1.2, start_ns=2_200_000_000
    )
    snap_spike = det.process(
        packets_to_frames(spike_pkts, 2_200_000_000, 3_400_000_000, fs_hz=FS_KNOCK)
    )
    confirmed_spike = [e for e in snap_spike.events if e.classification == "detected_event"]
    assert confirmed_spike == []


def test_insufficient_signal_quality_during_calibration():
    det = KnockDetector(source_mode="real", calibration_frames_required=200)
    det.start_calibration()
    move_pkts, _ = generate_simulated_packets(
        "mouse_movement", duration_s=1.2, start_ns=0
    )
    snap = det.process(packets_to_frames(move_pkts, 0, 1_200_000_000, fs_hz=FS_KNOCK))
    assert snap.state == "insufficient_signal_quality"
    assert snap.calibration is not None and not snap.calibration.quality_ok


def test_hardware_disconnection_and_mode_isolation():
    mock_hw = MockHardwareBackend(compatible=True)
    mgr = KnockLabManager(backend=mock_hw)
    s = mgr.connect(
        type("Req", (), {"mode": "real", "device_id": "rawmouse:mock1", "consent": True})()
    )
    assert s["mode"] == "real" and s["active"] is True

    # Triggering simulation while in real mode must fail with 409
    try:
        mgr.trigger_simulation(
            type("Sim", (), {"kind": "gentle_knock", "surface_gain": 1.0})()
        )
        assert False, "Expected HTTPException 409 in real mode"
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 409

    # Disconnect device mid-run
    mock_hw.connected = False
    import time
    time.sleep(0.02)
    s2 = mgr.step()
    assert s2["active"] is False
    assert s2["snapshot"]["state"] == "insufficient_signal_quality"


def test_repeatability_and_quantitative_metrics():
    """Evaluate TPR, FPR, Precision, Recall, F1, latency & repeatability across controlled trials."""
    tp = fp = tn = fn = 0
    latencies_ms: list[float] = []
    trial_recalls: list[float] = []

    for seed in range(10):
        det = _calibrated_detector()
        t_cursor = 1_000_000_000

        # Positive trial: gentle knock + surface variation
        gain = 0.75 + 0.08 * seed
        k_pkts, k_times = generate_simulated_packets(
            "gentle_knock", duration_s=1.2, seed=1729 + seed, start_ns=t_cursor, surface_gain=gain
        )
        snap_k = det.process(
            packets_to_frames(k_pkts, t_cursor, t_cursor + 1_200_000_000, fs_hz=FS_KNOCK)
        )
        confirmed_k = [e for e in snap_k.events if e.classification == "detected_event"]
        if len(confirmed_k) == 1:
            tp += 1
            trial_recalls.append(1.0)
            latencies_ms.append(max(0.0, confirmed_k[0].timestamp_ms - k_times[0]))
        else:
            fn += 1
            trial_recalls.append(0.0)

        t_cursor += 1_500_000_000
        # Negative trial: ordinary movement + quiet + 1-count glitch
        before_neg = len([e for e in det._events if e.classification == "detected_event"])
        m_pkts, _ = generate_simulated_packets(
            "mouse_movement", duration_s=1.2, seed=2000 + seed, start_ns=t_cursor
        )
        snap_m = det.process(
            packets_to_frames(m_pkts, t_cursor, t_cursor + 1_200_000_000, fs_hz=FS_KNOCK)
        )
        after_neg = len([e for e in snap_m.events if e.classification == "detected_event"])
        if after_neg > before_neg:
            fp += after_neg - before_neg
        else:
            tn += 1

    tpr = tp / max(1, tp + fn)
    fpr = fp / max(1, fp + tn)
    precision = tp / max(1, tp + fp)
    recall = tpr
    f1 = (2 * precision * recall) / max(1e-9, precision + recall)
    mean_latency = statistics.mean(latencies_ms) if latencies_ms else None
    repeatability = sum(trial_recalls) / len(trial_recalls)

    print(
        f"\nSIMULATION METRICS (10 trials): TP={tp} FP={fp} TN={tn} FN={fn} "
        f"TPR={tpr:.3f} FPR={fpr:.3f} Precision={precision:.3f} Recall={recall:.3f} "
        f"F1={f1:.3f} MeanLatencyMs={mean_latency:.2f} Repeatability={repeatability:.3f}"
    )
    assert tp >= 9 and fp == 0 and f1 >= 0.9


def test_knock_api_routes_and_existing_lab_untouched():
    with TestClient(app) as client:
        devs = client.get("/api/v1/knock/devices")
        assert devs.status_code == 200
        assert "devices" in devs.json()

        # Consent required
        denied = client.post(
            "/api/v1/knock/session/connect",
            json={"mode": "simulation", "consent": False},
        )
        assert denied.status_code == 403

        ok = client.post(
            "/api/v1/knock/session/connect",
            json={"mode": "simulation", "consent": True},
        )
        assert ok.status_code == 200
        assert ok.json()["mode"] == "simulation"

        cal = client.post(
            "/api/v1/knock/session/calibrate",
            json={"duration_s": 0.5, "sensitivity_sigma": 4.5},
        )
        assert cal.status_code == 200

        trig = client.post(
            "/api/v1/knock/simulate/trigger",
            json={"kind": "gentle_knock", "surface_gain": 1.0},
        )
        assert trig.status_code == 200

        rst = client.post("/api/v1/knock/session/reset", json={})
        assert rst.status_code == 200
        assert rst.json()["mode"] is None

        # Existing Signal Lab remains functional
        ana = client.post("/api/v1/analyses", json={})
        assert ana.status_code == 200 and ana.json()["source"] == "synthetic"
