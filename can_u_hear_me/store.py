"""Local single-server run ledger."""
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
from uuid import uuid4


def connect() -> sqlite3.Connection:
    folder = Path(os.getenv("CAN_U_HEAR_ME_DATA", "data"))
    folder.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(folder / "runs.sqlite", timeout=10, isolation_level=None)
    db.row_factory = sqlite3.Row
    return db


def init() -> None:
    with closing(connect()) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS runs(
          id TEXT PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP, config TEXT,
          state TEXT, progress INTEGER DEFAULT 0, result TEXT, error TEXT)""")
        db.execute("UPDATE runs SET state='failed', error='Service restarted' WHERE state='running'")


def reserve(config: dict) -> str | None:
    with closing(connect()) as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM runs WHERE state='running'").fetchone():
            return None
        uid = uuid4().hex
        db.execute("INSERT INTO runs(id, config, state) VALUES(?,?,'running')",
                   (uid, json.dumps(config)))
        db.commit()
        return uid


def update(uid: str, state: str, progress: int, result: dict | None = None,
           error: str | None = None) -> bool:
    with closing(connect()) as db:
        payload = json.dumps(result, allow_nan=False) if result else None
        return bool(db.execute("""UPDATE runs SET state=?, progress=?, result=?, error=?
                    WHERE id=? AND state='running'""", (state, progress, payload, error, uid)).rowcount)


def read(uid: str = "") -> list[dict]:
    with closing(connect()) as db:
        rows = db.execute("SELECT * FROM runs WHERE id=?", (uid,)) if uid else db.execute(
            "SELECT id,created,state,progress,config,error FROM runs ORDER BY rowid DESC LIMIT 100")
        out = [dict(row) for row in rows]
        for row in out:
            for key in ("config", "result"):
                if row.get(key):
                    row[key] = json.loads(row[key])
        return out
