"""Small standard-library client for LUMA's existing Express backend."""

import json
import os
from pathlib import Path
from typing import Any, Callable, Dict, Optional, Tuple
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen


def user_config_path() -> Path:
    config_dir = os.environ.get("APPDATA")
    root = Path(config_dir) if config_dir else Path.home() / ".config"
    return root / "Luma" / "config.json"


def load_user_config() -> Dict[str, Any]:
    path = user_config_path()
    if not path.is_file():
        return {}
    with path.open("r", encoding="utf-8") as config_file:
        value = json.load(config_file)
    if not isinstance(value, dict):
        raise ValueError(f"LUMA configuration must be a JSON object: {path}")
    return value


def save_user_config(config: Dict[str, Any]) -> Path:
    path = user_config_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary_path = path.with_suffix(".tmp")
    temporary_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    temporary_path.replace(path)
    return path


class BackendError(RuntimeError):
    """Raised when the configured LUMA backend cannot serve a request."""


class LumaBackendClient:
    def __init__(self, base_url: Optional[str] = None, user_id: str = "default-user"):
        config_url = load_user_config().get("backend_url")
        candidate_value = base_url or os.environ.get("LUMA_BACKEND_URL") or config_url or "http://127.0.0.1:3000"
        if not isinstance(candidate_value, str):
            raise BackendError("Configured LUMA backend URL must be a string.")
        candidate = candidate_value.rstrip("/")
        try:
            parsed = urlsplit(candidate)
            valid = (
                parsed.scheme in {"http", "https"}
                and parsed.hostname in {"localhost", "127.0.0.1", "::1"}
                and not parsed.username
                and not parsed.password
                and parsed.path in {"", "/"}
                and not parsed.query
                and not parsed.fragment
            )
        except ValueError:
            valid = False
        if not valid:
            raise BackendError("LUMA CLI backend must be a loopback HTTP(S) URL with no credentials or path.")
        self.base_url = candidate
        self.user_id = user_id

    def request_json(
        self,
        method: str,
        path: str,
        *,
        params: Optional[Dict[str, Any]] = None,
        body: Optional[Dict[str, Any]] = None,
        timeout: float = 10,
    ) -> Any:
        url = f"{self.base_url}/{path.lstrip('/')}"
        if params:
            url = f"{url}?{urlencode(params)}"
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Accept": "application/json", "X-Luma-User-Id": self.user_id}
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = Request(url, data=data, headers=headers, method=method.upper())
        try:
            with urlopen(request, timeout=timeout) as response:
                payload = response.read().decode("utf-8")
                return json.loads(payload) if payload else {}
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:500]
            raise BackendError(f"Backend returned HTTP {exc.code}: {detail or exc.reason}") from exc
        except (URLError, TimeoutError, OSError) as exc:
            raise BackendError(f"Cannot reach LUMA backend at {self.base_url}: {exc}") from exc
        except json.JSONDecodeError as exc:
            raise BackendError("LUMA backend returned an invalid JSON response.") from exc

    def get(self, path: str, *, params: Optional[Dict[str, Any]] = None, timeout: float = 10) -> Any:
        return self.request_json("GET", path, params=params, timeout=timeout)

    def post(
        self,
        path: str,
        body: Optional[Dict[str, Any]] = None,
        *,
        timeout: float = 10,
    ) -> Any:
        return self.request_json("POST", path, body=body or {}, timeout=timeout)

    def stream_chat(
        self,
        prompt: str,
        on_event: Callable[[str, Dict[str, Any]], None],
        *,
        channel_id: str = "cli-session",
        agent_id: str = "luma",
    ) -> Tuple[Optional[str], Optional[str]]:
        """Stream real backend task events; return (task_id, final error)."""
        request = Request(
            f"{self.base_url}/api/platform/chat/stream",
            data=json.dumps(
                {"prompt": prompt, "channelId": channel_id, "agentId": agent_id}
            ).encode("utf-8"),
            headers={
                "Accept": "text/event-stream",
                "Content-Type": "application/json",
                "X-Luma-User-Id": self.user_id,
            },
            method="POST",
        )
        task_id: Optional[str] = None
        try:
            with urlopen(request, timeout=300) as response:
                event_name = "message"
                for raw_line in response:
                    line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")
                    if not line:
                        event_name = "message"
                        continue
                    if line.startswith("event:"):
                        event_name = line[6:].strip()
                    elif line.startswith("data:"):
                        try:
                            payload = json.loads(line[5:].strip())
                        except json.JSONDecodeError:
                            payload = {"message": line[5:].strip()}
                        if isinstance(payload, dict):
                            task_id = payload.get("taskId") or task_id
                            on_event(event_name, payload)
            return task_id, None
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")[:500]
            return task_id, f"Backend returned HTTP {exc.code}: {detail or exc.reason}"
        except (URLError, TimeoutError, OSError) as exc:
            return task_id, f"Cannot reach LUMA backend at {self.base_url}: {exc}"
