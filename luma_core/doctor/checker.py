"""Installation diagnostics based on the current machine and live backend."""

import importlib.util
import os
import shutil
import sys
from pathlib import Path
from typing import List, Optional, Tuple

from rich.console import Console
from rich.table import Table

from luma_core.api.client import BackendError, LumaBackendClient

console = Console()
Check = Tuple[str, str, str]


def collect_doctor_checks(root: Optional[Path] = None, client: Optional[LumaBackendClient] = None) -> List[Check]:
    project_root = (root or Path(__file__).resolve().parents[2]).resolve()
    checks: List[Check] = []
    try:
        backend = client or LumaBackendClient()
        backend_config_error = None
    except BackendError as exc:
        backend = None
        backend_config_error = str(exc)

    checks.append(("Python runtime", "OK", f"{sys.version_info.major}.{sys.version_info.minor}.{sys.version_info.micro}"))
    for package in ("typer", "rich", "prompt_toolkit", "pydantic"):
        available = importlib.util.find_spec(package) is not None
        checks.append((f"Python dependency: {package}", "OK" if available else "MISSING", "Installed" if available else "Not installed"))

    node = shutil.which("node")
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    checks.append(("Node.js runtime", "OK" if node else "MISSING", node or "node not found in PATH"))
    checks.append(("npm", "OK" if npm else "MISSING", npm or "npm not found in PATH"))
    package_json = project_root / "package.json"
    checks.append(("Frontend project", "OK" if package_json.is_file() else "MISSING", str(package_json)))

    data_dir = Path(os.environ.get("LUMA_DATA_DIR", project_root / ".luma-data"))
    if not data_dir.is_absolute():
        data_dir = project_root / data_dir
    database_path = data_dir / "luma_connect.db"
    db_status = "OK" if database_path.is_file() else "NOT INITIALIZED"
    db_details = f"{database_path} ({database_path.stat().st_size} bytes)" if database_path.is_file() else str(database_path)
    checks.append(("SQLite database", db_status, db_details))

    if backend is None:
        checks.append(("LUMA backend", "INVALID CONFIG", backend_config_error or "Backend URL is invalid"))
        checks.append(("AI providers", "UNAVAILABLE", "Correct the loopback backend URL in luma setup"))
    else:
        try:
            providers = backend.get("/api/platform/providers").get("providers", [])
            connected = [p for p in providers if p.get("status") == "connected"]
            checks.append(("LUMA backend", "OK", f"Online at {backend.base_url}"))
            checks.append(("AI providers", "OK" if connected else "NOT CONFIGURED", f"{len(connected)} connected of {len(providers)} configured"))
        except BackendError as exc:
            checks.append(("LUMA backend", "OFFLINE", str(exc)))
            checks.append(("AI providers", "UNAVAILABLE", "Backend is not reachable"))

    try:
        if backend is None:
            raise BackendError(backend_config_error or "Backend URL is invalid")
        computer = backend.get("/api/platform/computer/state")
        permissions = computer.get("permissions") or {}
        computer_ready = bool(permissions.get("readOnly")) and not computer.get("emergencyStopped")
        computer_status = "OK" if computer_ready else "DISABLED"
        checks.append(("Computer control", computer_status, f"{computer.get('status', 'unknown')}; emergency stop={bool(computer.get('emergencyStopped'))}"))
    except BackendError as exc:
        checks.append(("Computer control", "UNAVAILABLE", str(exc)))

    try:
        if backend is None:
            raise BackendError(backend_config_error or "Backend URL is invalid")
        paper = backend.get("/api/platform/paper")
        account = paper.get("account")
        checks.append(("Paper trading", "OK" if account else "UNAVAILABLE", "Account loaded from backend" if account else "No paper account returned"))
    except BackendError as exc:
        checks.append(("Paper trading", "UNAVAILABLE", str(exc)))

    checks.append(("Live trading", "DISABLED", "CLI does not enable or submit live orders"))
    checks.append(("MCP connections", "NOT CHECKED", "Manage and verify MCP connections in the LUMA dashboard"))
    return checks


def run_doctor_checks() -> bool:
    """Render diagnostics and return whether the backend and CLI runtime are ready."""
    console.print("\n[bold grey70]LUMA DOCTOR[/]\n")
    table = Table(box=None, padding=(0, 2))
    table.add_column("Component", style="bold grey85", width=27)
    table.add_column("Status", width=18)
    table.add_column("Details", style="grey70")

    checks = collect_doctor_checks()
    for component, status, details in checks:
        color = "green" if status == "OK" else "yellow" if status in {"NOT INITIALIZED", "NOT CONFIGURED", "DISABLED", "NOT CHECKED"} else "red"
        table.add_row(component, f"[{color}]{status}[/{color}]", details)
    console.print(table)
    console.print()

    return all(status == "OK" for component, status, _ in checks if component not in {"MCP connections", "Live trading"})
