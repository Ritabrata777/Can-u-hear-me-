"""Modular OS-level mouse hardware acquisition layer.

Separates device enumeration, compatibility classification, and raw relative
HID displacement capture (`dx`, `dy`, timestamps) from FastAPI and DSP logic.

Browser Pointer Events are coalesced to display refresh rates and lack raw
hardware isolation. Standard OS HID mouse interfaces (Win32 Raw Input) expose
unaccelerated relative displacement counts `(lLastX, lLastY)` with sub-ms
timestamps, NOT raw 2D optical sensor camera frames.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import ctypes
import ctypes.wintypes as wt
import re
import sys
import threading
import time
from typing import Protocol


@dataclass(frozen=True)
class MouseDeviceInfo:
    id: str
    name: str
    interface_path: str
    vendor_id: str | None
    product_id: str | None
    buttons: int
    reported_sample_rate_hz: int
    compatibility: str  # "compatible" | "limited" | "unsupported"
    compatibility_reason: str
    is_external_candidate: bool


@dataclass(frozen=True)
class RawMotionPacket:
    t_ns: int
    dx: int
    dy: int


@dataclass(frozen=True)
class SamplingStats:
    packet_count: int
    min_dt_ms: float | None
    median_dt_ms: float | None
    estimated_hz: float | None
    dropped_absolute_packets: int
    connected: bool


class MouseAcquisitionBackend(Protocol):
    platform_supported: bool
    platform_note: str

    def enumerate_devices(self) -> list[MouseDeviceInfo]: ...
    def start(self, device_id: str) -> None: ...
    def stop(self) -> None: ...
    def drain(self) -> list[RawMotionPacket]: ...
    def stats(self) -> SamplingStats: ...


_VID_PID_RE = re.compile(r"VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})")
_TOUCHPAD_MARKERS = ("SYNA", "ELAN", "ALPS", "MSFT0001", "SYNAPTICS", "ETD", "DELL0")


def classify_hid_mouse(
    path: str, buttons: int, sample_rate: int
) -> tuple[str, str, bool, str | None, str | None, str]:
    """Classify a Raw Input RIM_TYPEMOUSE device honestly without claiming pixel access."""
    upper = path.upper()
    m = _VID_PID_RE.search(upper)
    vid = m.group(1) if m else None
    pid = m.group(2) if m else None
    is_touchpad = any(marker in upper for marker in _TOUCHPAD_MARKERS) or buttons == 0

    if is_touchpad:
        label = "Integrated Touchpad / Pointing Device"
        if vid and pid:
            label = f"Integrated/HID Pointing Device (VID:{vid} PID:{pid})"
        return (
            "unsupported",
            "Integrated touchpad or zero-button HID collection detected. Does not provide optical desk-vibration sensing.",
            False,
            vid,
            pid,
            label,
        )

    if vid and pid:
        label = f"HID Optical/Pointing Mouse (VID:{vid} PID:{pid})"
        if sample_rate and sample_rate >= 250:
            return (
                "compatible",
                f"External HID mouse reporting {sample_rate} Hz sample rate via relative displacement deltas (dx, dy). Raw optical sensor frames are not exposed by standard USB HID.",
                True,
                vid,
                pid,
                label,
            )
        return (
            "limited",
            "External HID mouse detected via relative displacement deltas (dx, dy). Desk-knock sensitivity depends on sensor CPI, polling rate, and firmware rest-deadzone gating.",
            True,
            vid,
            pid,
            label,
        )

    return (
        "limited",
        "Generic HID mouse detected via relative displacement deltas (dx, dy). Hardware vibration sensitivity is unverified.",
        True,
        vid,
        pid,
        "Generic HID Mouse",
    )


class UnsupportedPlatformBackend:
    """Fallback backend for non-Windows environments (e.g., Linux container)."""

    platform_supported = False

    def __init__(self, note: str | None = None) -> None:
        self.platform_note = (
            note
            or f"Direct Win32 Raw Input mouse capture is unavailable on '{sys.platform}'. Use Simulation Mode or run locally on Windows."
        )

    def enumerate_devices(self) -> list[MouseDeviceInfo]:
        return []

    def start(self, device_id: str) -> None:
        raise RuntimeError(self.platform_note)

    def stop(self) -> None:
        return None

    def drain(self) -> list[RawMotionPacket]:
        return []

    def stats(self) -> SamplingStats:
        return SamplingStats(0, None, None, None, 0, False)


if sys.platform == "win32":
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32

    WM_DESTROY = 0x0002
    WM_INPUT = 0x00FF
    WM_INPUT_DEVICE_CHANGE = 0x00FE
    WM_QUIT = 0x0012
    RIM_TYPEMOUSE = 0
    RID_INPUT = 0x10000003
    RIDI_DEVICENAME = 0x20000007
    RIDI_DEVICEINFO = 0x2000000B
    RIDEV_REMOVE = 0x00000001
    RIDEV_INPUTSINK = 0x00000100
    RIDEV_DEVNOTIFY = 0x00002000
    GIDC_REMOVAL = 2
    MOUSE_MOVE_ABSOLUTE = 0x0001
    HWND_MESSAGE = wt.HWND(-3)

    LRESULT = ctypes.c_ssize_t
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)

    user32.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
    user32.DefWindowProcW.restype = LRESULT
    user32.GetRawInputDeviceList.argtypes = [ctypes.c_void_p, ctypes.POINTER(wt.UINT), wt.UINT]
    user32.GetRawInputDeviceList.restype = wt.UINT
    user32.GetRawInputDeviceInfoW.argtypes = [wt.HANDLE, wt.UINT, ctypes.c_void_p, ctypes.POINTER(wt.UINT)]
    user32.GetRawInputDeviceInfoW.restype = wt.UINT
    user32.CreateWindowExW.argtypes = [
        wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID,
    ]
    user32.CreateWindowExW.restype = wt.HWND
    user32.DestroyWindow.argtypes = [wt.HWND]
    user32.DestroyWindow.restype = wt.BOOL
    user32.UnregisterClassW.argtypes = [wt.LPCWSTR, wt.HINSTANCE]
    user32.UnregisterClassW.restype = wt.BOOL
    user32.RegisterRawInputDevices.argtypes = [ctypes.c_void_p, wt.UINT, wt.UINT]
    user32.RegisterRawInputDevices.restype = wt.BOOL
    user32.GetRawInputData.argtypes = [wt.HANDLE, wt.UINT, ctypes.c_void_p, ctypes.POINTER(wt.UINT), wt.UINT]
    user32.GetRawInputData.restype = wt.UINT
    user32.PeekMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT, wt.UINT]
    user32.PeekMessageW.restype = wt.BOOL
    user32.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
    user32.GetMessageW.restype = wt.BOOL
    user32.TranslateMessage.argtypes = [ctypes.POINTER(wt.MSG)]
    user32.TranslateMessage.restype = wt.BOOL
    user32.DispatchMessageW.argtypes = [ctypes.POINTER(wt.MSG)]
    user32.DispatchMessageW.restype = LRESULT
    user32.PostQuitMessage.argtypes = [ctypes.c_int]
    user32.PostQuitMessage.restype = None
    user32.PostThreadMessageW.argtypes = [wt.DWORD, wt.UINT, wt.WPARAM, wt.LPARAM]
    user32.PostThreadMessageW.restype = wt.BOOL
    kernel32.GetModuleHandleW.argtypes = [wt.LPCWSTR]
    kernel32.GetModuleHandleW.restype = wt.HINSTANCE
    kernel32.GetCurrentThreadId.argtypes = []
    kernel32.GetCurrentThreadId.restype = wt.DWORD

    class RAWINPUTDEVICELIST(ctypes.Structure):
        _fields_ = [("hDevice", wt.HANDLE), ("dwType", wt.DWORD)]

    class RID_DEVICE_INFO_MOUSE(ctypes.Structure):
        _fields_ = [
            ("dwId", wt.DWORD),
            ("dwNumberOfButtons", wt.DWORD),
            ("dwSampleRate", wt.DWORD),
            ("fHasHorizontalWheel", wt.BOOL),
        ]

    class RID_DEVICE_INFO_HID(ctypes.Structure):
        _fields_ = [
            ("dwVendorId", wt.DWORD),
            ("dwProductId", wt.DWORD),
            ("dwVersionNumber", wt.DWORD),
            ("usUsagePage", wt.USHORT),
            ("usUsage", wt.USHORT),
        ]

    class _RID_UNION(ctypes.Union):
        _fields_ = [
            ("mouse", RID_DEVICE_INFO_MOUSE),
            ("hid", RID_DEVICE_INFO_HID),
            ("_pad", ctypes.c_byte * 32),
        ]

    class RID_DEVICE_INFO(ctypes.Structure):
        _fields_ = [("cbSize", wt.DWORD), ("dwType", wt.DWORD), ("u", _RID_UNION)]

    class RAWINPUTDEVICE(ctypes.Structure):
        _fields_ = [
            ("usUsagePage", wt.USHORT),
            ("usUsage", wt.USHORT),
            ("dwFlags", wt.DWORD),
            ("hwndTarget", wt.HWND),
        ]

    class RAWINPUTHEADER(ctypes.Structure):
        _fields_ = [
            ("dwType", wt.DWORD),
            ("dwSize", wt.DWORD),
            ("hDevice", wt.HANDLE),
            ("wParam", wt.WPARAM),
        ]

    class _RAWMOUSE_BUTTONS(ctypes.Structure):
        _fields_ = [("usButtonFlags", wt.USHORT), ("usButtonData", wt.USHORT)]

    class _RAWMOUSE_UNION(ctypes.Union):
        _fields_ = [("ulButtons", wt.ULONG), ("b", _RAWMOUSE_BUTTONS)]

    class RAWMOUSE(ctypes.Structure):
        _fields_ = [
            ("usFlags", wt.USHORT),
            ("u", _RAWMOUSE_UNION),
            ("ulRawButtons", wt.ULONG),
            ("lLastX", wt.LONG),
            ("lLastY", wt.LONG),
            ("ulExtraInformation", wt.ULONG),
        ]

    class RAWINPUT(ctypes.Structure):
        _fields_ = [("header", RAWINPUTHEADER), ("mouse", RAWMOUSE)]

    class WNDCLASSEXW(ctypes.Structure):
        _fields_ = [
            ("cbSize", wt.UINT),
            ("style", wt.UINT),
            ("lpfnWndProc", WNDPROC),
            ("cbClsExtra", ctypes.c_int),
            ("cbWndExtra", ctypes.c_int),
            ("hInstance", wt.HINSTANCE),
            ("hIcon", wt.HANDLE),
            ("hCursor", wt.HANDLE),
            ("hbrBackground", wt.HANDLE),
            ("lpszMenuName", wt.LPCWSTR),
            ("lpszClassName", wt.LPCWSTR),
            ("hIconSm", wt.HANDLE),
        ]

    class Win32RawMouseBackend:
        """Captures unaccelerated HID mouse relative deltas via Win32 WM_INPUT."""

        platform_supported = True
        platform_note = (
            "Windows Raw Input (user32.dll WM_INPUT) active. Captures relative HID displacement deltas (dx, dy) only — not optical pixel frames."
        )

        def __init__(self, max_packets: int = 20000) -> None:
            self._lock = threading.Lock()
            self._packets: deque[RawMotionPacket] = deque(maxlen=max_packets)
            self._dt_ns: deque[int] = deque(maxlen=512)
            self._last_pkt_ns: int | None = None
            self._packet_count = 0
            self._dropped_abs = 0
            self._connected = False
            self._target_handle: int | None = None
            self._thread: threading.Thread | None = None
            self._thread_id: int | None = None
            self._hwnd: wt.HWND | None = None
            self._ready = threading.Event()
            self._start_error: str | None = None

        def _enum_raw(self) -> list[tuple[int, MouseDeviceInfo]]:
            n = wt.UINT(0)
            if user32.GetRawInputDeviceList(None, ctypes.byref(n), ctypes.sizeof(RAWINPUTDEVICELIST)) != 0:
                return []
            if n.value == 0:
                return []
            arr = (RAWINPUTDEVICELIST * n.value)()
            count = user32.GetRawInputDeviceList(arr, ctypes.byref(n), ctypes.sizeof(RAWINPUTDEVICELIST))
            if count == 0xFFFFFFFF:
                return []

            out: list[tuple[int, MouseDeviceInfo]] = []
            for idx in range(count):
                dev = arr[idx]
                if dev.dwType != RIM_TYPEMOUSE:
                    continue
                handle_val = int(dev.hDevice)
                sz = wt.UINT(0)
                user32.GetRawInputDeviceInfoW(dev.hDevice, RIDI_DEVICENAME, None, ctypes.byref(sz))
                name_buf = ctypes.create_unicode_buffer(max(1, sz.value))
                user32.GetRawInputDeviceInfoW(dev.hDevice, RIDI_DEVICENAME, name_buf, ctypes.byref(sz))
                path = name_buf.value

                info = RID_DEVICE_INFO()
                info.cbSize = ctypes.sizeof(RID_DEVICE_INFO)
                isz = wt.UINT(info.cbSize)
                user32.GetRawInputDeviceInfoW(dev.hDevice, RIDI_DEVICEINFO, ctypes.byref(info), ctypes.byref(isz))
                buttons = int(info.u.mouse.dwNumberOfButtons)
                rate = int(info.u.mouse.dwSampleRate)

                compat, reason, is_ext, vid, pid, label = classify_hid_mouse(path, buttons, rate)
                dev_id = f"rawmouse:{handle_val:x}"
                out.append(
                    (
                        handle_val,
                        MouseDeviceInfo(
                            id=dev_id,
                            name=label,
                            interface_path=path,
                            vendor_id=vid,
                            product_id=pid,
                            buttons=buttons,
                            reported_sample_rate_hz=rate,
                            compatibility=compat,
                            compatibility_reason=reason,
                            is_external_candidate=is_ext,
                        ),
                    )
                )
            return out

        def enumerate_devices(self) -> list[MouseDeviceInfo]:
            return [info for _, info in self._enum_raw()]

        def start(self, device_id: str) -> None:
            self.stop()
            matches = [h for h, info in self._enum_raw() if info.id == device_id]
            if not matches:
                raise ValueError(f"Selected mouse device '{device_id}' is not connected.")
            self._target_handle = matches[0]
            with self._lock:
                self._packets.clear()
                self._dt_ns.clear()
                self._last_pkt_ns = None
                self._packet_count = 0
                self._dropped_abs = 0
                self._connected = True
            self._start_error = None
            self._ready.clear()
            self._thread = threading.Thread(target=self._loop, name="cuhm-raw-mouse", daemon=True)
            self._thread.start()
            self._ready.wait(timeout=3.0)
            if self._start_error:
                self.stop()
                raise RuntimeError(self._start_error)

        def _loop(self) -> None:
            self._thread_id = int(kernel32.GetCurrentThreadId())
            hinst = kernel32.GetModuleHandleW(None)
            cls_name = f"CUHMRawMouse_{self._thread_id}"

            @WNDPROC
            def wnd_proc(hwnd, msg, wparam, lparam):
                if msg == WM_INPUT:
                    self._on_raw_input(lparam)
                    return 0
                if msg == WM_INPUT_DEVICE_CHANGE:
                    if wparam == GIDC_REMOVAL and int(lparam) == self._target_handle:
                        with self._lock:
                            self._connected = False
                    return 0
                if msg == WM_DESTROY:
                    user32.PostQuitMessage(0)
                    return 0
                return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

            wc = WNDCLASSEXW()
            wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
            wc.lpfnWndProc = wnd_proc
            wc.hInstance = hinst
            wc.lpszClassName = cls_name
            atom = user32.RegisterClassExW(ctypes.byref(wc))
            if not atom:
                self._start_error = "Failed to register Win32 Raw Input window class."
                self._ready.set()
                return

            hwnd = user32.CreateWindowExW(0, cls_name, cls_name, 0, 0, 0, 0, 0, HWND_MESSAGE, None, hinst, None)
            if not hwnd:
                user32.UnregisterClassW(cls_name, hinst)
                self._start_error = "Failed to create Win32 message-only window."
                self._ready.set()
                return
            self._hwnd = hwnd

            rid = RAWINPUTDEVICE(0x01, 0x02, RIDEV_INPUTSINK | RIDEV_DEVNOTIFY, hwnd)
            if not user32.RegisterRawInputDevices(ctypes.byref(rid), 1, ctypes.sizeof(RAWINPUTDEVICE)):
                user32.DestroyWindow(hwnd)
                user32.UnregisterClassW(cls_name, hinst)
                self._hwnd = None
                self._start_error = "Failed to register Win32 Raw Input mouse listener."
                self._ready.set()
                return

            msg = wt.MSG()
            user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)
            self._ready.set()
            while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
                user32.TranslateMessage(ctypes.byref(msg))
                user32.DispatchMessageW(ctypes.byref(msg))

            rid_off = RAWINPUTDEVICE(0x01, 0x02, RIDEV_REMOVE, None)
            user32.RegisterRawInputDevices(ctypes.byref(rid_off), 1, ctypes.sizeof(RAWINPUTDEVICE))
            if self._hwnd:
                user32.DestroyWindow(self._hwnd)
                self._hwnd = None
            user32.UnregisterClassW(cls_name, hinst)

        def _on_raw_input(self, lparam: int) -> None:
            hraw = wt.HANDLE(lparam)
            size = wt.UINT(0)
            if user32.GetRawInputData(hraw, RID_INPUT, None, ctypes.byref(size), ctypes.sizeof(RAWINPUTHEADER)) != 0:
                return
            if size.value < ctypes.sizeof(RAWINPUT):
                return
            buf = (ctypes.c_ubyte * size.value)()
            if user32.GetRawInputData(hraw, RID_INPUT, buf, ctypes.byref(size), ctypes.sizeof(RAWINPUTHEADER)) == 0xFFFFFFFF:
                return
            raw = ctypes.cast(buf, ctypes.POINTER(RAWINPUT)).contents
            if raw.header.dwType != RIM_TYPEMOUSE:
                return
            if self._target_handle is not None and int(raw.header.hDevice) != self._target_handle:
                return
            if raw.mouse.usFlags & MOUSE_MOVE_ABSOLUTE:
                with self._lock:
                    self._dropped_abs += 1
                return
            dx = int(raw.mouse.lLastX)
            dy = int(raw.mouse.lLastY)
            if dx == 0 and dy == 0:
                return
            now_ns = time.perf_counter_ns()
            with self._lock:
                if self._last_pkt_ns is not None:
                    dt = now_ns - self._last_pkt_ns
                    if 200_000 <= dt <= 250_000_000:
                        self._dt_ns.append(dt)
                self._last_pkt_ns = now_ns
                self._packet_count += 1
                self._packets.append(RawMotionPacket(t_ns=now_ns, dx=dx, dy=dy))

        def stop(self) -> None:
            if self._thread_id is not None:
                user32.PostThreadMessageW(self._thread_id, WM_QUIT, 0, 0)
            if self._thread is not None and self._thread.is_alive():
                self._thread.join(timeout=2.0)
            self._thread = None
            self._thread_id = None
            self._target_handle = None
            with self._lock:
                self._packets.clear()
                self._dt_ns.clear()
                self._connected = False

        def drain(self) -> list[RawMotionPacket]:
            with self._lock:
                items = list(self._packets)
                self._packets.clear()
                return items

        def stats(self) -> SamplingStats:
            with self._lock:
                dts = sorted(self._dt_ns)
                min_dt = dts[0] / 1e6 if dts else None
                med_dt = dts[len(dts) // 2] / 1e6 if dts else None
                est_hz = round(1000.0 / med_dt, 1) if med_dt and med_dt > 0 else None
                return SamplingStats(
                    packet_count=self._packet_count,
                    min_dt_ms=round(min_dt, 3) if min_dt is not None else None,
                    median_dt_ms=round(med_dt, 3) if med_dt is not None else None,
                    estimated_hz=est_hz,
                    dropped_absolute_packets=self._dropped_abs,
                    connected=self._connected,
                )


def create_hardware_backend() -> MouseAcquisitionBackend:
    if sys.platform == "win32":
        return Win32RawMouseBackend()
    return UnsupportedPlatformBackend()
