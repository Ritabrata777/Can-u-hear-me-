"""FastAPI routes & session coordinator for CUHM Live Mouse Knock Detection Lab."""

from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import asdict
import threading
import time
from typing import Literal
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, ConfigDict, Field
from .hardware import (
    MouseAcquisitionBackend,
    MouseDeviceInfo,
    RawMotionPacket,
    SamplingStats,
    create_hardware_backend,
)
from .knock_dsp import (
    FS_KNOCK,
    KnockDetector,
    generate_simulated_packets,
    packets_to_frames,
    snapshot_to_dict,
)

router = APIRouter(prefix="/knock", tags=["knock-lab"])


class ConnectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["real", "simulation"]
    device_id: str | None = None
    consent: bool = False


class CalibrateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    duration_s: float = Field(2.0, ge=0.5, le=10.0)
    sensitivity_sigma: float = Field(4.5, ge=2.0, le=10.0)


class SimulateTriggerRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Literal["gentle_knock", "repeated_knocks", "mouse_movement", "noise_spike"]
    surface_gain: float = Field(1.0, ge=0.25, le=3.0)


class KnockLabManager:
    """Thread-safe coordinator isolating hardware capture, simulation, and DSP."""

    def __init__(self, backend: MouseAcquisitionBackend | None = None) -> None:
        self._lock = threading.Lock()
        self.backend: MouseAcquisitionBackend = backend or create_hardware_backend()
        self.mode: Literal["real", "simulation"] | None = None
        self.device: MouseDeviceInfo | None = None
        self.detector: KnockDetector | None = None
        self.active = False
        self.sim_packets: deque[RawMotionPacket] = deque(maxlen=20000)
        self._sim_packet_count = 0
        self._last_tick_ns: int = 0
        self._ticker_task: asyncio.Task | None = None

    def list_devices(self) -> dict:
        devs = self.backend.enumerate_devices()
        return {
            "platform_supported": self.backend.platform_supported,
            "platform_note": self.backend.platform_note,
            "devices": [asdict(d) for d in devs],
        }

    def connect(self, req: ConnectRequest) -> dict:
        if not req.consent:
            raise HTTPException(403, "Explicit visitor consent is required before connecting.")
        with self._lock:
            self._stop_locked(clear_all=True)
            if req.mode == "simulation":
                self.mode = "simulation"
                self.device = MouseDeviceInfo(
                    id="simulation:synthetic",
                    name="Simulated Optical Mouse (Illustrative Only)",
                    interface_path="synthetic://knock-lab",
                    vendor_id=None,
                    product_id=None,
                    buttons=3,
                    reported_sample_rate_hz=int(FS_KNOCK),
                    compatibility="compatible",
                    compatibility_reason="SIMULATION MODE: generates synthetic damped vibration signals for pipeline demonstration.",
                    is_external_candidate=False,
                )
                self.detector = KnockDetector(source_mode="simulation", fs_hz=FS_KNOCK)
                self.active = True
                self._last_tick_ns = time.perf_counter_ns()
            else:
                if not self.backend.platform_supported:
                    self.mode = "real"
                    self.device = None
                    self.detector = KnockDetector(source_mode="real", fs_hz=FS_KNOCK)
                    self.detector.state = "unsupported_hardware"
                    self.detector.status_detail = self.backend.platform_note
                    self.active = False
                    return self._state_locked()

                devices = self.backend.enumerate_devices()
                target = next((d for d in devices if d.id == req.device_id), None)
                if target is None:
                    raise HTTPException(404, "Selected mouse device not found.")
                self.mode = "real"
                self.device = target
                self.detector = KnockDetector(source_mode="real", fs_hz=FS_KNOCK)
                if target.compatibility == "unsupported":
                    self.detector.state = "unsupported_hardware"
                    self.detector.status_detail = target.compatibility_reason
                    self.active = False
                    return self._state_locked()
                try:
                    self.backend.start(target.id)
                except (RuntimeError, ValueError) as exc:
                    self.detector.state = "unsupported_hardware"
                    self.detector.status_detail = str(exc)
                    self.active = False
                    return self._state_locked()
                self.active = True
                self._last_tick_ns = time.perf_counter_ns()
        return self.state()

    def calibrate(self, req: CalibrateRequest) -> dict:
        with self._lock:
            if self.detector is None or self.mode is None:
                raise HTTPException(409, "Connect a device or start Simulation Mode first.")
            if self.detector.state == "unsupported_hardware":
                raise HTTPException(409, self.detector.status_detail)
            if self.mode == "real" and not self.active and self.device:
                try:
                    self.backend.start(self.device.id)
                    self.active = True
                except (RuntimeError, ValueError) as exc:
                    self.detector.state = "insufficient_signal_quality"
                    self.detector.status_detail = str(exc)
                    return self._state_locked()
            if self.mode == "simulation":
                self.active = True
            self.detector.calibration_frames_required = max(
                40, int(round(req.duration_s * FS_KNOCK))
            )
            self.detector.sensitivity_sigma = req.sensitivity_sigma
            self.detector.start_calibration()
            self._last_tick_ns = time.perf_counter_ns()
            if self.mode == "real":
                self.backend.drain()
            else:
                self.sim_packets.clear()
            return self._state_locked()

    def start(self) -> dict:
        with self._lock:
            if self.detector is None or self.mode is None:
                raise HTTPException(409, "Connect a device or start Simulation Mode first.")
            if self.detector.state == "unsupported_hardware":
                raise HTTPException(409, self.detector.status_detail)
            if self.mode == "real" and not self.active and self.device:
                try:
                    self.backend.start(self.device.id)
                except (RuntimeError, ValueError) as exc:
                    self.detector.state = "insufficient_signal_quality"
                    self.detector.status_detail = str(exc)
                    return self._state_locked()
            self.active = True
            self._last_tick_ns = time.perf_counter_ns()
            if self.detector.calibration and self.detector.calibration.quality_ok:
                self.detector.state = "monitoring"
                self.detector.status_detail = "Monitoring calibrated sensor baseline."
            return self._state_locked()

    def stop(self) -> dict:
        with self._lock:
            self._stop_locked(clear_all=False)
            if self.detector and self.detector.state not in ("unsupported_hardware", "insufficient_signal_quality"):
                self.detector.status_detail = "Acquisition stopped by visitor."
            return self._state_locked()

    def reset(self) -> dict:
        with self._lock:
            self._stop_locked(clear_all=True)
            return self._state_locked()

    def trigger_simulation(self, req: SimulateTriggerRequest) -> dict:
        with self._lock:
            if self.mode != "simulation" or self.detector is None:
                raise HTTPException(409, "Synthetic triggers are only permitted in Simulation Mode.")
            if not self.active:
                self.active = True
                self._last_tick_ns = time.perf_counter_ns()
            now_ns = time.perf_counter_ns()
            pkts, _ = generate_simulated_packets(
                kind=req.kind,
                duration_s=1.2,
                seed=int(now_ns % 1_000_000),
                start_ns=now_ns,
                surface_gain=req.surface_gain,
            )
            self.sim_packets.extend(pkts)
            self._sim_packet_count += len(pkts)
            return {"queued_packets": len(pkts), "kind": req.kind}

    def step(self) -> dict:
        with self._lock:
            if not self.active or self.detector is None or self.mode is None:
                return self._state_locked()
            now_ns = time.perf_counter_ns()
            step_ns = int(1_000_000_000 / FS_KNOCK)
            if now_ns - self._last_tick_ns < step_ns:
                return self._state_locked()
            # Align end_ns to integer frame boundaries so no sub-frame drift accumulates
            n_frames = min(100, int((now_ns - self._last_tick_ns) // step_ns))
            end_ns = self._last_tick_ns + n_frames * step_ns

            if self.mode == "real":
                stats = self.backend.stats()
                if not stats.connected:
                    self.active = False
                    self.backend.stop()
                    self.detector.state = "insufficient_signal_quality"
                    self.detector.status_detail = "Mouse device disconnected during acquisition."
                    return self._state_locked()
                pkts = self.backend.drain()
            else:
                pkts = []
                while self.sim_packets and self.sim_packets[0].t_ns <= end_ns:
                    pkts.append(self.sim_packets.popleft())

            frames = packets_to_frames(pkts, self._last_tick_ns, end_ns, fs_hz=FS_KNOCK)
            self._last_tick_ns = end_ns
            if self.detector.state != "waiting_for_baseline":
                self.detector.process(frames)
            return self._state_locked()

    def state(self) -> dict:
        with self._lock:
            return self._state_locked()

    def _stop_locked(self, clear_all: bool) -> None:
        self.active = False
        self.backend.stop()
        self.sim_packets.clear()
        self._sim_packet_count = 0
        if clear_all:
            self.mode = None
            self.device = None
            self.detector = None

    def _state_locked(self) -> dict:
        if self.mode == "real":
            sampling = asdict(self.backend.stats())
        elif self.mode == "simulation":
            sampling = asdict(
                SamplingStats(
                    packet_count=self._sim_packet_count,
                    min_dt_ms=5.0,
                    median_dt_ms=5.0,
                    estimated_hz=FS_KNOCK,
                    dropped_absolute_packets=0,
                    connected=self.active,
                )
            )
        else:
            sampling = asdict(SamplingStats(0, None, None, None, 0, False))

        return {
            "mode": self.mode,
            "active": self.active,
            "device": asdict(self.device) if self.device else None,
            "sampling": sampling,
            "snapshot": snapshot_to_dict(self.detector.snapshot()) if self.detector else None,
        }


manager = KnockLabManager()


@router.get("/devices")
def list_knock_devices() -> dict:
    return manager.list_devices()


@router.post("/session/connect")
def connect_knock_session(req: ConnectRequest) -> dict:
    return manager.connect(req)


@router.post("/session/calibrate")
def calibrate_knock_session(req: CalibrateRequest) -> dict:
    return manager.calibrate(req)


@router.post("/session/start")
def start_knock_session() -> dict:
    return manager.start()


@router.post("/session/stop")
def stop_knock_session() -> dict:
    return manager.stop()


@router.post("/session/reset")
def reset_knock_session() -> dict:
    return manager.reset()


@router.get("/session/state")
def get_knock_state() -> dict:
    return manager.step()


@router.post("/simulate/trigger")
def trigger_knock_simulation(req: SimulateTriggerRequest) -> dict:
    return manager.trigger_simulation(req)


async def knock_events_ws(socket: WebSocket, origins: set[str]) -> None:
    if socket.headers.get("origin") not in origins:
        await socket.close(code=1008)
        return
    await socket.accept()
    try:
        while True:
            await socket.send_json(manager.step())
            await asyncio.sleep(0.1)
    except WebSocketDisconnect:
        return
