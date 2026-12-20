"""Local SQLite store: profile, settings and interviews."""

import json
import sqlite3
import threading
import time
import uuid

from .settings import DATA_DIR, Settings

_lock = threading.Lock()
DATA_DIR.mkdir(parents=True, exist_ok=True)
_db = sqlite3.connect(DATA_DIR / "turtle.db", check_same_thread=False)
_db.row_factory = sqlite3.Row
_db.executescript(
    """
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS interviews (
        id TEXT PRIMARY KEY,
        round TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at REAL NOT NULL,
        ended_at REAL,
        resume TEXT NOT NULL,
        transcript TEXT NOT NULL DEFAULT '[]',
        editor TEXT NOT NULL DEFAULT '',
        whiteboard TEXT NOT NULL DEFAULT ''
    );
    """
)

# Columns added after the first release; add them to older databases in place.
_MIGRATIONS = {
    "feedback": "ALTER TABLE interviews ADD COLUMN feedback TEXT",
    # none | generating | ready | error | empty (nothing to score)
    "feedback_status": "ALTER TABLE interviews ADD COLUMN feedback_status TEXT NOT NULL DEFAULT 'none'",
    "feedback_error": "ALTER TABLE interviews ADD COLUMN feedback_error TEXT",
}
_existing = {r["name"] for r in _db.execute("PRAGMA table_info(interviews)")}
with _db:
    for column, ddl in _MIGRATIONS.items():
        if column not in _existing:
            _db.execute(ddl)

_JSON_COLUMNS = {"transcript", "feedback"}


def _get(key: str):
    row = _db.execute("SELECT value FROM kv WHERE key = ?", (key,)).fetchone()
    return json.loads(row["value"]) if row else None


def _put(key: str, value) -> None:
    with _lock, _db:
        _db.execute(
            "INSERT INTO kv (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, json.dumps(value)),
        )


def get_profile() -> dict | None:
    return _get("profile")


def put_profile(profile: dict) -> None:
    _put("profile", profile)


def get_settings() -> Settings:
    return Settings.model_validate(_get("settings") or {})


def put_settings(s: Settings) -> None:
    _put("settings", s.model_dump())


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["resume"] = json.loads(d["resume"])
    d["transcript"] = json.loads(d["transcript"])
    d["feedback"] = json.loads(d["feedback"]) if d["feedback"] else None
    return d


def create_interview(round_: str, resume: dict) -> dict:
    iid = uuid.uuid4().hex[:12]
    with _lock, _db:
        _db.execute(
            "INSERT INTO interviews (id, round, status, created_at, resume) VALUES (?, ?, ?, ?, ?)",
            (iid, round_, "in_progress", time.time(), json.dumps(resume)),
        )
    return get_interview(iid)


def get_interview(iid: str) -> dict | None:
    r = _db.execute("SELECT * FROM interviews WHERE id = ?", (iid,)).fetchone()
    return _row(r) if r else None


def list_interviews() -> list[dict]:
    rows = _db.execute("SELECT * FROM interviews ORDER BY created_at DESC").fetchall()
    return [_row(r) for r in rows]


def update_interview(iid: str, **fields) -> None:
    allowed = {
        "status", "ended_at", "transcript", "editor", "whiteboard",
        "feedback", "feedback_status", "feedback_error",
    }
    if not fields.keys() <= allowed:
        raise ValueError(f"cannot update {fields.keys() - allowed}")
    cols = ", ".join(f"{k} = ?" for k in fields)
    vals = [
        json.dumps(v) if k in _JSON_COLUMNS and v is not None else v for k, v in fields.items()
    ]
    with _lock, _db:
        _db.execute(f"UPDATE interviews SET {cols} WHERE id = ?", (*vals, iid))


def fail_interrupted_feedback() -> None:
    """Feedback that was generating when the server stopped will never finish; mark it retryable."""
    with _lock, _db:
        _db.execute(
            "UPDATE interviews SET feedback_status = 'error', "
            "feedback_error = 'The server restarted while writing feedback.' "
            "WHERE feedback_status = 'generating'"
        )
