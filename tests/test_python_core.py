"""Tests for approval gates, truthful tool output, and backend task streaming."""

import tempfile
import unittest
import shutil
from pathlib import Path
from types import SimpleNamespace

from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.cli.commands import SLASH_COMMANDS, get_command, search_commands
from luma_core.engine.orchestrator import agent_core
from luma_core.tools.base import ToolRegistry
from luma_core.tools.computer_tool import ComputerControlTool
from luma_core.tools.market_tool import MarketDataTool
from luma_core.tools.python_tool import PythonExecuteTool
from luma_core.tools.repair_tool import SelfRepairTool
from luma_core.tools.terminal_tool import TerminalExecuteTool
from luma_core.security.sandbox import SandboxUnavailable, _copy_workspace, run_sandboxed


class TestLumaAgentCore(unittest.TestCase):
    def test_backend_client_refuses_remote_or_path_scoped_urls(self):
        with self.assertRaises(BackendError):
            LumaBackendClient("https://example.com")
        with self.assertRaises(BackendError):
            LumaBackendClient("http://127.0.0.1:3000/api")
        self.assertEqual(LumaBackendClient("http://127.0.0.1:3000").base_url, "http://127.0.0.1:3000")

    def test_python_execution_requires_approval_and_fails_closed_without_sandbox(self):
        tool = PythonExecuteTool()
        denied = tool.execute(code="print('should not run')")
        self.assertFalse(denied["ok"])
        self.assertIn("approval", denied["error"])

        result = tool.execute(
            code="print('PYTHON_TOOL_OK', 12 * 2)",
            approved=True,
            cwd=str(Path.cwd()),
        )
        if not shutil.which("docker"):
            self.assertFalse(result["ok"])
            self.assertIn("refusing to run code with host permissions", result["error"])
        else:
            self.assertTrue(result["ok"], result)
            self.assertIn("PYTHON_TOOL_OK 24", result["stdout"])
            self.assertIn("Docker container", result["execution_note"])

    def test_terminal_requires_approval_and_restricts_workspace(self):
        tool = TerminalExecuteTool()
        denied = tool.execute(command="Write-Output 'not run'")
        self.assertFalse(denied["ok"])
        self.assertIn("approval", denied["error"])

        outside = Path(tempfile.gettempdir()).resolve()
        if not outside.is_relative_to(Path.cwd().resolve()):
            result = tool.execute(command="Write-Output 'no'", approved=True, cwd=str(outside))
            self.assertFalse(result["ok"])
            self.assertIn("authorized workspace", result["error"])

        blocked = tool.execute(command="format-volume -DriveLetter D", approved=True)
        self.assertFalse(blocked["ok"])
        self.assertIn("safety policy", blocked["error"])

    def test_sandbox_workspace_staging_excludes_credentials_and_local_state(self):
        with tempfile.TemporaryDirectory() as source_dir, tempfile.TemporaryDirectory() as target_dir:
            source = Path(source_dir)
            target = Path(target_dir)
            (source / "main.py").write_text("print('safe')\n", encoding="utf-8")
            (source / ".env").write_text("TOKEN=do-not-copy\n", encoding="utf-8")
            (source / "private.key").write_text("key-material\n", encoding="utf-8")
            (source / ".luma-data").mkdir()
            (source / ".luma-data" / "luma_connect.db").write_text("private-db\n", encoding="utf-8")
            _copy_workspace(source, target)
            self.assertTrue((target / "main.py").is_file())
            self.assertFalse((target / ".env").exists())
            self.assertFalse((target / "private.key").exists())
            self.assertFalse((target / ".luma-data").exists())

    def test_sandbox_rejects_working_directory_outside_workspace(self):
        with tempfile.TemporaryDirectory() as workspace_dir, tempfile.TemporaryDirectory() as outside_dir:
            with self.assertRaises(ValueError):
                run_sandboxed(
                    ["python", "-c", "print('not run')"],
                    Path(workspace_dir),
                    working_directory=Path(outside_dir),
                    timeout_seconds=2,
                )

    def test_unavailable_integrations_report_disconnected_not_fabricated_data(self):
        unavailable_url = "http://127.0.0.1:1"
        market = MarketDataTool(unavailable_url).execute(symbol="BTC/USD", action="quote")
        self.assertFalse(market["ok"])
        self.assertIn("Cannot reach LUMA backend", market["error"])

        computer = ComputerControlTool(unavailable_url).execute(action="active_window")
        self.assertFalse(computer["ok"])
        self.assertIn("Cannot reach LUMA backend", computer["error"])

    def test_self_repair_diagnoses_without_modifying_the_workspace(self):
        tool = SelfRepairTool()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "valid.py").write_text("value = 1\n", encoding="utf-8")
            result = tool.execute(action="diagnose", workspace=str(root))
            self.assertTrue(result["ok"], result)
            self.assertFalse(result["changes_applied"])

            (root / "invalid.py").write_text("def broken(:\n", encoding="utf-8")
            failed = tool.execute(action="diagnose", workspace=str(root))
            self.assertFalse(failed["ok"])
            self.assertTrue(failed["checks"]["python_syntax"]["errors"])
            self.assertFalse(failed["changes_applied"])

    def test_tool_registry_validates_and_honors_tool_status(self):
        registry = ToolRegistry()
        tool = PythonExecuteTool()
        registry.register(tool)

        missing_approval = registry.execute("python_execute", code="print('x')")
        self.assertFalse(missing_approval["ok"])
        self.assertIn("approved", missing_approval["error"])
        self.assertTrue(registry.set_status("python_execute", "disabled"))
        disabled = registry.execute("python_execute", code="print('x')", approved=True)
        self.assertFalse(disabled["ok"])
        self.assertIn("disabled", disabled["error"])
        self.assertEqual(tool.spec.input_schema["required"], ["code", "approved"])

    def test_cli_task_is_completed_only_after_backend_done_event(self):
        original_client = agent_core.client
        emitted = []

        def fake_stream(prompt, on_event):
            task_id = "backend-task-123"
            on_event("task_update", {"taskId": task_id, "data": {"id": task_id, "status": "running"}})
            on_event("token", {"taskId": task_id, "data": "Verified response"})
            on_event("done", {"taskId": task_id, "data": {"id": task_id, "status": "completed"}})
            return task_id, None

        try:
            agent_core.client = SimpleNamespace(stream_chat=fake_stream)
            plan = agent_core.plan_task("Summarize this task")
            self.assertEqual(len(plan.steps), 1)
            completed = agent_core.execute_plan(plan, emitted.append)
            self.assertEqual(completed.status, "completed")
            self.assertEqual(completed.task_id, "backend-task-123")
            self.assertEqual(completed.steps[0].status, "completed")
        finally:
            agent_core.client = original_client

        agent_core.client = SimpleNamespace(
            stream_chat=lambda prompt, on_event: (None, "backend unavailable")
        )
        try:
            plan = agent_core.execute_plan(agent_core.plan_task("Unavailable"))
            self.assertEqual(plan.status, "failed")
            self.assertIn("backend unavailable", plan.steps[0].result["error"])
        finally:
            agent_core.client = original_client

    def test_slash_command_registry_contains_only_implemented_commands(self):
        self.assertGreaterEqual(len(SLASH_COMMANDS), 20)
        self.assertIsNotNone(get_command("/doctor"))
        self.assertEqual(get_command("/doctor").category, "System")
        self.assertIsNone(get_command("/mcp"))
        self.assertTrue(search_commands("market"))


if __name__ == "__main__":
    unittest.main()
