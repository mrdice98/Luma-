"""Approval-gated terminal access confined to the configured workspace."""

import os
import re
from pathlib import Path
from typing import Any, Dict

from luma_core.security.sandbox import SandboxUnavailable, run_sandboxed
from luma_core.tools.base import BaseTool, ToolParameter, ToolSpec


_NEVER_RUN = (
    "format-volume",
    "remove-partition",
    "diskpart",
    "stop-computer",
    "restart-computer",
    "clear-eventlog",
    "set-executionpolicy",
    "git reset --hard",
    "git clean -fd",
    "rm -rf",
    "rmdir /s",
    "shutdown ",
)
_SECRET_PATTERNS = (
    re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/-]+=*"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"(?i)((?:api[_-]?key|token|password|secret)\s*[=:]\s*)[^\s,;]+"),
)


def _redact(text: str) -> str:
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(lambda match: f"{match.group(1) if match.lastindex else ''}[REDACTED]", text)
    return text


def _workspace_root() -> Path:
    return Path(os.environ.get("LUMA_WORKSPACE", Path.cwd())).resolve()


class TerminalExecuteTool(BaseTool):
    def __init__(self):
        super().__init__(ToolSpec(
            name="terminal_execute",
            description="Runs a human-approved shell command inside an isolated Docker container; fails closed when the sandbox is unavailable.",
            parameters=[
                ToolParameter(name="command", type="string", description="Shell command to run.", required=True),
                ToolParameter(name="cwd", type="string", description="Workspace directory; defaults to its root.", required=False),
                ToolParameter(name="approved", type="boolean", description="Must be true after explicit user approval.", required=True),
            ],
            permission_level="terminal_operations",
            category="terminal",
            timeout_seconds=45,
        ))

    def execute(self, **kwargs) -> Dict[str, Any]:
        command = str(kwargs.get("command", "")).strip()
        if not command:
            return {"ok": False, "error": "Command cannot be empty."}
        if kwargs.get("approved") is not True:
            return {"ok": False, "error": "Terminal execution requires explicit user approval."}

        lowered = command.lower()
        blocked = next((pattern for pattern in _NEVER_RUN if pattern in lowered), None)
        if blocked:
            return {"ok": False, "error": f"Command rejected by safety policy: {blocked}."}

        root = _workspace_root()
        cwd = Path(kwargs.get("cwd") or root).resolve()
        try:
            cwd.relative_to(root)
        except ValueError:
            return {"ok": False, "error": f"Working directory must be inside the authorized workspace ({root})."}
        if not cwd.is_dir():
            return {"ok": False, "error": f"Working directory does not exist: {cwd}"}

        try:
            result = run_sandboxed(
                ["/bin/sh", "-lc", command],
                root,
                working_directory=cwd,
                timeout_seconds=min(max(int(kwargs.get("timeout_seconds", self.spec.timeout_seconds)), 1), 120),
            )
        except TimeoutError:
            return {"ok": False, "error": "Sandbox command timed out."}
        except (OSError, SandboxUnavailable, ValueError) as exc:
            return {"ok": False, "error": str(exc)}

        return {
            "ok": result.exit_code == 0,
            "exit_code": result.exit_code,
            "stdout": _redact(result.output.strip()),
            "stderr": "",
            "output_truncated": result.truncated,
            "working_directory": str(cwd),
            "execution_note": "Command ran in a network-disabled Linux container against a read-only staged copy; workspace changes are not persisted.",
        }
