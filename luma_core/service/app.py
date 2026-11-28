"""Authenticated Python execution worker; task orchestration remains in Express."""

import hashlib
import hmac
import json
import os
import shutil
import sqlite3
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import AsyncIterator, Iterator, Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, model_validator

from luma_core.security.sandbox import (
    SandboxCancelled,
    SandboxUnavailable,
    check_sandbox_available,
    run_sandboxed,
)
from luma_core.tools.terminal_tool import _redact


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    initialize_store()
    yield


app = FastAPI(title="LUMA Local Execution Worker", version="1.0", lifespan=lifespan)
executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="luma-worker")
cancel_events: dict[str, threading.Event] = {}
cancel_lock = threading.Lock()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _db_path() -> Path:
    configured = os.environ.get("LUMA_AGENT_SERVICE_DB")
    if configured:
        path = Path(configured).expanduser().resolve()
    else:
        data_dir = os.environ.get("LUMA_DATA_DIR")
        root = Path(data_dir).expanduser() if data_dir else Path(__file__).resolve().parents[2] / ".luma-data"
        path = root / "agent_execution_jobs.db"
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _connect() -> sqlite3.Connection:
    connection = sqlite3.connect(_db_path(), timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA busy_timeout=5000")
    return connection


@contextmanager
def _database() -> Iterator[sqlite3.Connection]:
    connection = _connect()
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_store() -> None:
    with _database() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS execution_jobs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                parent_task_id TEXT,
                idempotency_key TEXT NOT NULL,
                request_hash TEXT NOT NULL,
                kind TEXT NOT NULL,
                status TEXT NOT NULL,
                progress TEXT NOT NULL,
                result_json TEXT,
                error TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                UNIQUE(user_id, idempotency_key)
            );
            CREATE TABLE IF NOT EXISTS execution_job_events (
                sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                job_id TEXT NOT NULL,
                event_type TEXT NOT NULL,
                detail TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY(job_id) REFERENCES execution_jobs(id) ON DELETE CASCADE
            );
            """
        )
        interrupted = connection.execute(
            "SELECT id FROM execution_jobs WHERE status IN ('queued', 'running', 'cancelling')"
        ).fetchall()
        for row in interrupted:
            connection.execute(
                """
                UPDATE execution_jobs
                SET status = 'failed',
                    error = ?,
                    progress = ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    "Worker restarted; the command was not replayed.",
                    "Interrupted by worker restart. Not replayed because completion is unknown.",
                    _now(),
                    row["id"],
                ),
            )
            _append_event(connection, row["id"], "recovered", "Interrupted job marked failed; no replay.")


def _append_event(connection: sqlite3.Connection, job_id: str, event_type: str, detail: str) -> None:
    connection.execute(
        "INSERT INTO execution_job_events (job_id, event_type, detail, created_at) VALUES (?, ?, ?, ?)",
        (job_id, event_type, str(_redact(detail))[:500], _now()),
    )


def _job_dict(row: sqlite3.Row, connection: sqlite3.Connection) -> dict[str, object]:
    events = connection.execute(
        """
        SELECT event_type, detail, created_at
        FROM execution_job_events WHERE job_id = ? ORDER BY sequence ASC
        """,
        (row["id"],),
    ).fetchall()
    return {
        "id": row["id"],
        "parentTaskId": row["parent_task_id"],
        "kind": row["kind"],
        "status": row["status"],
        "progress": row["progress"],
        "result": json.loads(row["result_json"]) if row["result_json"] else None,
        "error": row["error"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
        "events": [dict(event) for event in events],
    }


async def require_service_token(
    authorization: str | None = Header(default=None),
    x_luma_service_token: str | None = Header(default=None),
) -> None:
    expected = os.environ.get("LUMA_AGENT_SERVICE_TOKEN", "").strip()
    supplied = x_luma_service_token or (
        authorization.removeprefix("Bearer ").strip() if authorization else ""
    )
    if not expected:
        raise HTTPException(status_code=503, detail="Python service token is not configured.")
    if not supplied or not hmac.compare_digest(supplied, expected):
        raise HTTPException(status_code=401, detail="Invalid Python service token.")


class JobRequest(BaseModel):
    user_id: str = Field(min_length=2, max_length=64, pattern=r"^[a-zA-Z0-9._-]+$")
    approved: bool = False
    parent_task_id: str | None = Field(default=None, max_length=128)
    idempotency_key: str = Field(min_length=8, max_length=128)
    kind: Literal["python", "terminal"]
    code: str | None = Field(default=None, max_length=64_000)
    command: str | None = Field(default=None, max_length=8_000)
    cwd: str | None = Field(default=None, max_length=1024)
    timeout_seconds: int = Field(default=30, ge=1, le=120)

    @model_validator(mode="after")
    def require_payload(self) -> "JobRequest":
        if self.approved is not True:
            raise ValueError("Python and terminal jobs require explicit approval.")
        if self.kind == "python" and not self.code:
            raise ValueError("Python jobs require code.")
        if self.kind == "terminal" and not self.command:
            raise ValueError("Terminal jobs require a command.")
        return self

    def digest(self) -> str:
        content = json.dumps(
            {
                "kind": self.kind,
                "code": self.code,
                "command": self.command,
                "cwd": self.cwd,
                "timeout_seconds": self.timeout_seconds,
                "parent_task_id": self.parent_task_id,
            },
            sort_keys=True,
        )
        return hashlib.sha256(content.encode("utf-8")).hexdigest()


def _worker_workspace() -> Path:
    root = os.environ.get("LUMA_WORKSPACE")
    return Path(root).expanduser().resolve() if root else Path(__file__).resolve().parents[2]


def _run_job(job_id: str, request: JobRequest) -> None:
    with _database() as connection:
        row = connection.execute("SELECT status FROM execution_jobs WHERE id = ?", (job_id,)).fetchone()
        if not row:
            return
        if row["status"] == "cancelling":
            connection.execute(
                "UPDATE execution_jobs SET status = 'cancelled', progress = ?, updated_at = ? WHERE id = ?",
                ("Cancelled before execution.", _now(), job_id),
            )
            _append_event(connection, job_id, "cancelled", "Cancelled before execution.")
            with cancel_lock:
                cancel_events.pop(job_id, None)
            return
        if row["status"] != "queued":
            return
        connection.execute(
            "UPDATE execution_jobs SET status = 'running', progress = ?, updated_at = ? WHERE id = ?",
            ("Starting isolated worker.", _now(), job_id),
        )
        _append_event(connection, job_id, "started", "Starting isolated worker.")

    with cancel_lock:
        cancel_event = cancel_events.setdefault(job_id, threading.Event())
    workspace = _worker_workspace()
    working_directory = Path(request.cwd).expanduser() if request.cwd else workspace
    if not working_directory.is_absolute():
        working_directory = workspace / working_directory
    try:
        command = (
            ["python", "-I", "-c", request.code or ""]
            if request.kind == "python"
            else ["/bin/sh", "-lc", request.command or ""]
        )
        result = run_sandboxed(
            command,
            workspace,
            working_directory=working_directory,
            timeout_seconds=request.timeout_seconds,
            cancel_event=cancel_event,
        )
        result_value = {
            "exitCode": result.exit_code,
            "output": str(_redact(result.output))[-64_000:],
            "outputTruncated": result.truncated,
            "isolation": "docker-linux-readonly-staged-workspace-network-disabled",
        }
        status = "completed" if result.exit_code == 0 else "failed"
        error = None if result.exit_code == 0 else f"Command exited with status {result.exit_code}."
        progress = "Execution completed." if status == "completed" else "Execution failed."
    except SandboxCancelled as exc:
        result_value = None
        status = "cancelled"
        error = str(_redact(str(exc)))
        progress = "Sandbox process cancelled and cleaned up."
    except (SandboxUnavailable, TimeoutError, OSError, ValueError) as exc:
        result_value = None
        status = "failed"
        error = str(_redact(str(exc)))[:500]
        progress = "Execution failed; no host-process fallback was attempted."
    except Exception as exc:
        result_value = None
        status = "failed"
        error = str(_redact(str(exc)))[:500]
        progress = "Worker failed unexpectedly."

    with _database() as connection:
        connection.execute(
            """
            UPDATE execution_jobs
            SET status = ?, progress = ?, result_json = ?, error = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, progress, json.dumps(result_value) if result_value else None, error, _now(), job_id),
        )
        _append_event(connection, job_id, status, error or progress)
    with cancel_lock:
        cancel_events.pop(job_id, None)


@app.get("/health")
def health() -> dict[str, object]:
    sandbox_available, sandbox_message = check_sandbox_available()
    return {
        "ok": True,
        "service": "luma-python-worker",
        "sandboxAvailable": sandbox_available,
        "sandboxMessage": sandbox_message,
        "dockerCliAvailable": bool(shutil.which("docker")),
        "browserAutomationAvailable": False,
        "hostPythonExecution": False,
    }


@app.post("/jobs", dependencies=[Depends(require_service_token)])
def create_job(request: JobRequest) -> dict[str, object]:
    initialize_store()
    with _database() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = connection.execute(
            "SELECT * FROM execution_jobs WHERE user_id = ? AND idempotency_key = ?",
            (request.user_id, request.idempotency_key),
        ).fetchone()
        if row:
            if row["request_hash"] != request.digest():
                raise HTTPException(status_code=409, detail="Idempotency key was already used for a different request.")
            return {"ok": True, "job": _job_dict(row, connection), "reused": True}

        active_total = connection.execute(
            "SELECT COUNT(*) AS count FROM execution_jobs WHERE status IN ('queued', 'running', 'cancelling')"
        ).fetchone()["count"]
        active_user = connection.execute(
            "SELECT COUNT(*) AS count FROM execution_jobs WHERE user_id = ? AND status IN ('queued', 'running', 'cancelling')",
            (request.user_id,),
        ).fetchone()["count"]
        if int(active_total) >= 8 or int(active_user) >= 3:
            raise HTTPException(status_code=429, detail="Execution queue is full; retry after active jobs finish.")

        job_id = f"pyjob-{uuid.uuid4().hex}"
        now = _now()
        connection.execute(
            """
            INSERT INTO execution_jobs (
              id, user_id, parent_task_id, idempotency_key, request_hash, kind,
              status, progress, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?)
            """,
            (
                job_id,
                request.user_id,
                request.parent_task_id,
                request.idempotency_key,
                request.digest(),
                request.kind,
                "Queued for the isolated worker.",
                now,
                now,
            ),
        )
        _append_event(connection, job_id, "queued", "Queued for the isolated worker.")
        row = connection.execute("SELECT * FROM execution_jobs WHERE id = ?", (job_id,)).fetchone()
        response = _job_dict(row, connection)

    with cancel_lock:
        cancel_events[job_id] = threading.Event()
    executor.submit(_run_job, job_id, request)
    return {"ok": True, "job": response, "reused": False}


@app.get("/jobs/{job_id}", dependencies=[Depends(require_service_token)])
def get_job(job_id: str, user_id: str) -> dict[str, object]:
    with _database() as connection:
        row = connection.execute(
            "SELECT * FROM execution_jobs WHERE id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Execution job not found.")
        return {"ok": True, "job": _job_dict(row, connection)}


@app.post("/jobs/{job_id}/cancel", dependencies=[Depends(require_service_token)])
def cancel_job(job_id: str, user_id: str) -> dict[str, object]:
    with _database() as connection:
        row = connection.execute(
            "SELECT status FROM execution_jobs WHERE id = ? AND user_id = ?",
            (job_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Execution job not found.")
        if row["status"] not in {"queued", "running"}:
            return {"ok": False, "error": f"Job cannot be cancelled in status {row['status']}."}
        connection.execute(
            "UPDATE execution_jobs SET status = 'cancelling', progress = ?, updated_at = ? WHERE id = ?",
            ("Cancellation requested.", _now(), job_id),
        )
        _append_event(connection, job_id, "cancelling", "Cancellation requested.")
    with cancel_lock:
        event = cancel_events.setdefault(job_id, threading.Event())
        event.set()
    return {"ok": True, "status": "cancelling"}


@app.get("/jobs", dependencies=[Depends(require_service_token)])
def list_jobs(user_id: str, limit: int = 50) -> dict[str, object]:
    with _database() as connection:
        rows = connection.execute(
            "SELECT * FROM execution_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
            (user_id, min(max(limit, 1), 100)),
        ).fetchall()
        return {"ok": True, "jobs": [_job_dict(row, connection) for row in rows]}

