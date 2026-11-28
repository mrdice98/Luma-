"""Truthful project diagnostics; never applies code changes automatically."""

import ast
import os
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List

from luma_core.tools.base import BaseTool, ToolParameter, ToolSpec


def _project_root() -> Path:
    return Path(os.environ.get("LUMA_WORKSPACE", Path.cwd())).resolve()


def _run(command: List[str], cwd: Path, timeout: int = 180) -> Dict[str, Any]:
    if os.name == "nt" and command[0].lower().endswith((".cmd", ".bat")):
        command = ["cmd.exe", "/d", "/c", *command]
    try:
        result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=timeout, check=False)
        return {
            "ok": result.returncode == 0,
            "exit_code": result.returncode,
            "stdout": result.stdout[-12000:].strip(),
            "stderr": result.stderr[-12000:].strip(),
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"Timed out after {timeout} seconds."}
    except OSError as exc:
        return {"ok": False, "error": str(exc)}


def _python_syntax_errors(root: Path) -> List[str]:
    excluded = {".git", "node_modules", ".venv", "venv", "dist", "build", "__pycache__"}
    errors = []
    for current, dirs, filenames in os.walk(root):
        dirs[:] = [name for name in dirs if name not in excluded]
        for filename in filenames:
            if not filename.endswith(".py"):
                continue
            path = Path(current) / filename
            try:
                ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
            except (SyntaxError, UnicodeDecodeError) as exc:
                errors.append(f"{path}: {exc}")
    return errors


class SelfRepairTool(BaseTool):
    def __init__(self):
        super().__init__(ToolSpec(
            name="self_repair",
            description="Runs project diagnostics and tests; code changes require a separate reviewed patch.",
            parameters=[
                ToolParameter(name="action", type="string", description="Action: diagnose, test, or checkpoint.", required=True),
                ToolParameter(name="params", type="object", description="Action parameters.", required=False, default={}),
            ],
            permission_level="file_operations",
            category="repair",
            timeout_seconds=180,
        ))

    def execute(self, **kwargs) -> Dict[str, Any]:
        action = kwargs.get("action", "diagnose")
        root = Path(kwargs.get("workspace") or _project_root()).resolve()
        if not root.is_dir():
            return {"ok": False, "error": f"Workspace does not exist: {root}"}

        if action == "checkpoint":
            git = shutil.which("git")
            if not git:
                return {"ok": False, "error": "Git is not installed; no checkpoint was created."}
            status = _run([git, "rev-parse", "--show-toplevel"], root, timeout=10)
            if not status["ok"]:
                return {"ok": False, "error": "Workspace is not a Git repository; no checkpoint was created."}
            return {
                "ok": False,
                "error": "Checkpoint creation is not implemented for preserving staged, unstaged, and untracked changes safely.",
                "git_root": status["stdout"],
            }

        if action not in {"diagnose", "test"}:
            return {"ok": False, "error": f"Unknown self-repair action: {action}"}

        syntax_errors = _python_syntax_errors(root)
        checks: Dict[str, Dict[str, Any]] = {
            "python_syntax": {"ok": not syntax_errors, "errors": syntax_errors[:20]},
        }
        npm = shutil.which("npm") or shutil.which("npm.cmd")
        if npm and (root / "package.json").is_file():
            commands = {
                "test": [npm, "test"],
            } if action == "test" else {
                "lint": [npm, "run", "lint"],
                "test": [npm, "test"],
            }
            for name, command in commands.items():
                checks[name] = _run(command, root)
        elif not npm and (root / "package.json").is_file():
            checks["node_project"] = {"ok": False, "error": "npm was not found in PATH."}

        return {
            "ok": all(check.get("ok", False) for check in checks.values()),
            "workspace": str(root),
            "has_errors": any(not check.get("ok", False) for check in checks.values()),
            "checks": checks,
            "changes_applied": False,
        }
