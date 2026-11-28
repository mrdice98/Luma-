"""Approval-gated Python execution in a separate process."""

from pathlib import Path
from typing import Any, Dict

from luma_core.security.sandbox import SandboxUnavailable, run_sandboxed
from luma_core.tools.base import BaseTool, ToolParameter, ToolSpec
from luma_core.tools.terminal_tool import _redact, _workspace_root


class PythonExecuteTool(BaseTool):
    def __init__(self):
        super().__init__(ToolSpec(
            name="python_execute",
            description="Runs explicitly approved Python code inside an isolated Docker container; fails closed when the sandbox is unavailable.",
            parameters=[
                ToolParameter(name="code", type="string", description="Python source code.", required=True),
                ToolParameter(name="cwd", type="string", description="Workspace directory; defaults to its root.", required=False),
                ToolParameter(name="approved", type="boolean", description="Must be true after explicit user approval.", required=True),
            ],
            permission_level="terminal_operations",
            category="python",
            timeout_seconds=30,
        ))

    def execute(self, **kwargs) -> Dict[str, Any]:
        code = str(kwargs.get("code", ""))
        if not code.strip():
            return {"ok": False, "error": "Code cannot be empty."}
        if kwargs.get("approved") is not True:
            return {"ok": False, "error": "Python execution requires explicit user approval."}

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
                ["python", "-I", "-c", code],
                root,
                working_directory=cwd,
                timeout_seconds=min(max(int(kwargs.get("timeout_seconds", self.spec.timeout_seconds)), 1), 120),
            )
        except TimeoutError:
            return {"ok": False, "error": "Sandbox execution timed out."}
        except (OSError, SandboxUnavailable, ValueError) as exc:
            return {"ok": False, "error": str(exc)}

        return {
            "ok": result.exit_code == 0,
            "exit_code": result.exit_code,
            "stdout": _redact(result.output.strip()),
            "stderr": "",
            "output_truncated": result.truncated,
            "working_directory": str(cwd),
            "execution_note": "Docker container: network disabled, staged workspace read-only, resource limits enabled; workspace changes are not persisted.",
        }
