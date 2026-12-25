"""Loopback only. Serve the compiled UI or use the Vite development proxy."""
import asyncio
import logging
import os
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, Header, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from starlette.concurrency import run_in_threadpool
from pydantic import ValidationError
from . import store
from .dataset import LIMIT, decode, manifest
from .dsp import Settings, analyze
from .study import Study, run
from .report import report
from .knock_routes import knock_events_ws, manager as knock_manager, router as knock_router

log = logging.getLogger("uvicorn.error")
origins = {f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5173, 8000)}
if space_host := os.getenv("SPACE_HOST", "").strip():
    origins.add(f"https://{space_host}")
for extra in os.getenv("CAN_U_HEAR_ME_ALLOWED_ORIGINS", "").split(","):
    if extra.strip():
        origins.add(extra.strip())
allowed_hosts = [
    h.strip()
    for h in os.getenv("CAN_U_HEAR_ME_ALLOWED_HOSTS", "localhost,127.0.0.1,testserver").split(",")
    if h.strip()
]
if space_host and "*" not in allowed_hosts and space_host not in allowed_hosts:
    allowed_hosts.append(space_host)
jobs: set[asyncio.Task] = set()


@asynccontextmanager
async def lifespan(app: FastAPI):
    store.init()
    yield
    knock_manager.reset()
    if jobs:
        await asyncio.gather(*jobs, return_exceptions=True)


app = FastAPI(title="can u hear me?", version="0.1", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=allowed_hosts)
base = "/api/v1"


@app.middleware("http")
async def guard(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin not in origins:
        return JSONResponse({"detail": "Origin rejected"}, 403)
    if request.method == "POST" and request.headers.get("content-type", "").split(";")[0].strip().lower() not in (
            "application/json", "audio/wav"):
        return JSONResponse({"detail": "Expected JSON or WAV"}, 415)
    response = await call_next(request)
    response.headers["Permissions-Policy"] = "microphone=(), camera=()"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.post(base + "/analyses")
def laboratory(c: Settings) -> dict:
    return analyze(c)


@app.post(base + "/datasets/synthetic")
def dataset(c: Study) -> dict:
    return {"config": c.model_dump(), "families": manifest(c.seed)}


@app.post(base + "/datasets/import", openapi_extra={"requestBody": {
    "required": True, "content": {"audio/wav": {"schema": {"type": "string", "format": "binary"}}}}})
async def inspect_audio(request: Request, expires: date, consent: Literal["research"],
                        reference: str = Header(alias="X-Consent-Reference", pattern=r"^[a-zA-Z0-9_]{1,64}$"),
                        mode: str = "off", cutoff: float = 1500,
                        lower: float = 200, normalize: bool = False) -> dict:
    """Ephemeral inspection only. Supply an opaque permission reference, never a name."""
    if expires < date.today() or not 1 <= len(reference.strip()) <= 64:
        raise HTTPException(403, "Current research permission required")
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > LIMIT:
            raise HTTPException(413, "File exceeds 20 MiB")
        raw.extend(chunk)
    try:
        c = Settings(mode=mode, cutoff=cutoff, lower=lower, normalize=normalize)
        fs, x = await run_in_threadpool(decode, bytes(raw))
        return await run_in_threadpool(analyze, c, x, fs)
    except (ValueError, ValidationError) as exc:
        raise HTTPException(422, "Invalid PCM WAV or filter configuration") from exc


def execute(uid: str, c: Study) -> None:
    def progress(p: int) -> None:
        if not store.update(uid, "running", p):
            raise InterruptedError
    try:
        result = run(c, progress)
        store.update(uid, "succeeded", 100, result)
    except InterruptedError:
        log.info("Cancelled study %s", uid)
    except Exception:
        log.exception("Study failed %s", uid)
        store.update(uid, "failed", 0, error="Study failed. Check local server log.")


@app.post(base + "/runs", status_code=202)
async def start(c: Study) -> dict:
    uid = store.reserve(c.model_dump())
    if not uid:
        raise HTTPException(409, "A study is already in progress")
    task = asyncio.create_task(asyncio.to_thread(execute, uid, c))
    jobs.add(task)
    task.add_done_callback(jobs.discard)
    return {"id": uid}


@app.get(base + "/runs")
def history() -> list:
    return store.read()


@app.get(base + "/runs/{uid}")
def detail(uid: str) -> dict:
    rows = store.read(uid)
    if not rows:
        raise HTTPException(404, "Unknown study")
    return rows[0]


@app.delete(base + "/runs/{uid}")
def cancel(uid: str) -> dict:
    if not store.update(uid, "cancelled", 0):
        raise HTTPException(409, "No active study with this ID")
    return {"state": "cancelled"}


@app.get(base + "/runs/{uid}/report", response_class=HTMLResponse)
def export(uid: str) -> HTMLResponse:
    row = detail(uid)
    if not row["result"]:
        raise HTTPException(409, "No completed results")
    return HTMLResponse(report(row["id"], {**row["result"], "created_utc": row["created"]}),
                        headers={"Content-Disposition": f'attachment; filename="can_u_hear_me-{uid}.html"'})


@app.websocket(base + "/runs/{uid}/events")
async def events(socket: WebSocket, uid: str):
    if socket.headers.get("origin") not in origins:
        await socket.close(code=1008)
        return
    await socket.accept()
    try:
        while True:
            rows = store.read(uid)
            if not rows:
                await socket.close(code=1008)
                return
            row = rows[0]
            await socket.send_json({k: row[k] for k in ("state", "progress")})
            if row["state"] != "running":
                await socket.close()
                return
            await asyncio.sleep(.75)
    except WebSocketDisconnect:
        return


app.include_router(knock_router, prefix=base)


@app.websocket(base + "/knock/events")
async def knock_events(socket: WebSocket):
    await knock_events_ws(socket, origins)


dist = Path(__file__).resolve().parents[1] / "web" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="ui")
