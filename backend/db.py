"""SpeakBook AI — SQLite storage. One workspace (the user's own app config) and many entries per device id."""
from __future__ import annotations

import json
import os
import sqlite3
import threading
from datetime import datetime
from pathlib import Path

DB_PATH = Path(os.environ.get("DB_PATH", Path(__file__).resolve().parent.parent / "data" / "speakbook.db"))
_lock = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS workspace (
    device_id   TEXT PRIMARY KEY,
    lang        TEXT NOT NULL DEFAULT 'hi',
    persona     TEXT NOT NULL,
    name        TEXT NOT NULL DEFAULT '',
    config_json TEXT NOT NULL DEFAULT '{}',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS entry (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    device_id    TEXT NOT NULL,
    register_key TEXT NOT NULL,
    kind         TEXT NOT NULL DEFAULT '',
    values_json  TEXT NOT NULL DEFAULT '{}',
    person       TEXT,
    delta        REAL,
    date         TEXT NOT NULL,
    created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entry_device ON entry(device_id, register_key, date);
"""


def connect() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(DB_PATH, check_same_thread=False)
    con.row_factory = sqlite3.Row
    return con


_con: sqlite3.Connection | None = None


def con() -> sqlite3.Connection:
    global _con
    if _con is None:
        _con = connect()
        _con.executescript(SCHEMA)
        _con.commit()
    return _con


def reset_connection(path: str | None = None) -> None:
    """Used by tests to point at a fresh database file."""
    global _con, DB_PATH
    if _con is not None:
        _con.close()
    _con = None
    if path:
        DB_PATH = Path(path)


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


# ------------------------------------------------------------------ workspace

def save_workspace(device_id: str, lang: str, persona: str, name: str, config: dict) -> dict:
    with _lock:
        c = con()
        t = now_iso()
        c.execute(
            """INSERT INTO workspace(device_id, lang, persona, name, config_json, created_at, updated_at)
               VALUES(?,?,?,?,?,?,?)
               ON CONFLICT(device_id) DO UPDATE SET lang=excluded.lang, persona=excluded.persona, name=excluded.name,
               config_json=excluded.config_json, updated_at=excluded.updated_at""",
            (device_id, lang, persona, name, json.dumps(config, ensure_ascii=False), t, t),
        )
        c.commit()
    return get_workspace(device_id)


def get_workspace(device_id: str) -> dict | None:
    row = con().execute("SELECT * FROM workspace WHERE device_id=?", (device_id,)).fetchone()
    if not row:
        return None
    cfg = json.loads(row["config_json"] or "{}")
    return {"device_id": row["device_id"], "lang": row["lang"], "persona": row["persona"], "name": row["name"], **cfg,
            "created_at": row["created_at"], "updated_at": row["updated_at"]}


def update_config(device_id: str, patch: dict) -> dict | None:
    ws = get_workspace(device_id)
    if not ws:
        return None
    cfg = {k: v for k, v in ws.items() if k not in ("device_id", "lang", "persona", "name", "created_at", "updated_at")}
    for k, v in patch.items():
        if isinstance(v, dict) and isinstance(cfg.get(k), dict):
            cfg[k] = {**cfg[k], **v}
        else:
            cfg[k] = v
    return save_workspace(device_id, ws["lang"], ws["persona"], ws["name"], cfg)


def delete_workspace(device_id: str) -> None:
    with _lock:
        c = con()
        c.execute("DELETE FROM workspace WHERE device_id=?", (device_id,))
        c.execute("DELETE FROM entry WHERE device_id=?", (device_id,))
        c.commit()


# ------------------------------------------------------------------ entries

def _row(r: sqlite3.Row) -> dict:
    return {"id": r["id"], "register": r["register_key"], "kind": r["kind"], "values": json.loads(r["values_json"] or "{}"),
            "person": r["person"], "delta": r["delta"], "date": r["date"], "created_at": r["created_at"]}


def add_entry(device_id: str, register_key: str, values: dict, *, kind: str = "", person: str | None = None,
              delta: float | None = None, date: str | None = None) -> dict:
    with _lock:
        c = con()
        cur = c.execute(
            "INSERT INTO entry(device_id, register_key, kind, values_json, person, delta, date, created_at) VALUES(?,?,?,?,?,?,?,?)",
            (device_id, register_key, kind, json.dumps(values or {}, ensure_ascii=False), person, delta,
             date or datetime.now().date().isoformat(), now_iso()),
        )
        c.commit()
        rid = cur.lastrowid
    return _row(con().execute("SELECT * FROM entry WHERE id=?", (rid,)).fetchone())


def list_entries(device_id: str, register_key: str | None = None) -> list[dict]:
    q = "SELECT * FROM entry WHERE device_id=?"
    args: list = [device_id]
    if register_key:
        q += " AND register_key=?"
        args.append(register_key)
    q += " ORDER BY date, id"
    return [_row(r) for r in con().execute(q, args).fetchall()]


def delete_last(device_id: str) -> dict | None:
    with _lock:
        c = con()
        r = c.execute("SELECT * FROM entry WHERE device_id=? ORDER BY id DESC LIMIT 1", (device_id,)).fetchone()
        if not r:
            return None
        c.execute("DELETE FROM entry WHERE id=?", (r["id"],))
        c.commit()
    return _row(r)


def delete_entry(device_id: str, entry_id: int) -> bool:
    with _lock:
        c = con()
        cur = c.execute("DELETE FROM entry WHERE device_id=? AND id=?", (device_id, entry_id))
        c.commit()
    return cur.rowcount > 0


def update_entry_values(device_id: str, entry_id: int, patch: dict) -> dict | None:
    with _lock:
        c = con()
        row = c.execute("SELECT * FROM entry WHERE id=? AND device_id=?", (entry_id, device_id)).fetchone()
        if not row:
            return None
        values = {**json.loads(row["values_json"] or "{}"), **patch}
        c.execute("UPDATE entry SET values_json=? WHERE id=?", (json.dumps(values, ensure_ascii=False), entry_id))
        c.commit()
    return _row(con().execute("SELECT * FROM entry WHERE id=?", (entry_id,)).fetchone())
