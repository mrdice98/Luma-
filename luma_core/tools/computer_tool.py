"""Computer-use status and screenshots via the shared desktop backend."""

from typing import Any, Dict, Optional

from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.tools.base import BaseTool, ToolParameter, ToolSpec


class ComputerControlTool(BaseTool):
    def __init__(self, backend_url: Optional[str] = None):
        self.client = LumaBackendClient(backend_url)
        super().__init__(ToolSpec(
            name="computer_control",
            description="Reads computer-use state or requests a screenshot from the shared LUMA backend.",
            parameters=[
                ToolParameter(name="action", type="string", description="Supported actions: active_window, screenshot.", required=True),
            ],
            permission_level="normal_interaction",
            category="computer",
            timeout_seconds=20,
        ))

    def execute(self, **kwargs) -> Dict[str, Any]:
        action = kwargs.get("action", "")
        try:
            if action == "active_window":
                state = self.client.get("/api/platform/computer/state")
                error = state.get("inspectionError")
                return {
                    "ok": bool((state.get("currentApp") or state.get("currentTitle")) and not error),
                    "process": state.get("currentApp"),
                    "title": state.get("currentTitle"),
                    "status": state.get("status"),
                    "permissions": state.get("permissions"),
                    "error": error,
                }
            if action == "screenshot":
                result = self.client.post("/api/platform/computer/screenshot")
                return {
                    "ok": bool(result.get("ok") and result.get("screenshotUrl")),
                    "screenshot_url": result.get("screenshotUrl"),
                    "error": None if result.get("screenshotUrl") else "Backend did not return a screenshot.",
                }
            return {"ok": False, "error": f"Unsupported computer action: {action}"}
        except BackendError as exc:
            return {"ok": False, "error": str(exc)}
