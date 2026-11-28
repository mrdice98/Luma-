"""Python CLI adapter to the shared LUMA autonomous-task backend."""

import uuid
from typing import Any, Callable, Dict, List, Optional

from pydantic import BaseModel

from luma_core.api.client import LumaBackendClient
from luma_core.tools.base import registry
from luma_core.tools.computer_tool import ComputerControlTool
from luma_core.tools.market_tool import MarketDataTool
from luma_core.tools.python_tool import PythonExecuteTool
from luma_core.tools.repair_tool import SelfRepairTool
from luma_core.tools.terminal_tool import TerminalExecuteTool


class AgentStep(BaseModel):
    id: str
    agent: str
    title: str
    tool_name: Optional[str] = None
    tool_args: Optional[Dict[str, Any]] = None
    status: str = "pending"
    result: Optional[Any] = None


class AgentPlan(BaseModel):
    task_id: str
    goal: str
    steps: List[AgentStep]
    status: str = "pending"


class AutonomousAgentCore:
    def __init__(self, backend_url: Optional[str] = None):
        self.client = LumaBackendClient(backend_url)
        for tool in (
            PythonExecuteTool(),
            TerminalExecuteTool(),
            ComputerControlTool(),
            MarketDataTool(backend_url),
            SelfRepairTool(),
        ):
            registry.register(tool)

    def plan_task(self, prompt: str) -> AgentPlan:
        """Create a truthful CLI dispatch plan; task reasoning lives in the backend."""
        task_id = f"cli_{uuid.uuid4().hex[:12]}"
        return AgentPlan(
            task_id=task_id,
            goal=prompt,
            steps=[AgentStep(
                id=f"{task_id}_dispatch",
                agent="LUMA",
                title="Submit task to the shared LUMA agent backend",
                tool_name="backend_chat",
            )],
        )

    def execute_plan(
        self,
        plan: AgentPlan,
        on_step_callback: Optional[Callable[[AgentStep], None]] = None,
    ) -> AgentPlan:
        """Stream real backend progress; never mark an unexecuted step complete."""
        step = plan.steps[0]
        plan.status = "running"
        step.status = "in_progress"
        if on_step_callback:
            on_step_callback(step)

        final_error: Optional[str] = None
        received_done = False

        def on_event(event_name: str, payload: Dict[str, Any]) -> None:
            nonlocal final_error, received_done
            data = payload.get("data")
            if event_name == "task_update" and isinstance(data, dict):
                plan.task_id = str(data.get("id") or payload.get("taskId") or plan.task_id)
                step.title = f"LUMA task {data.get('status', 'running')}"
                step.result = data
            elif event_name == "agent_state":
                agent_id = payload.get("agentId")
                if agent_id:
                    step.agent = str(agent_id).upper()
                step.title = f"Agent status: {payload.get('status', 'working')}"
            elif event_name == "tool_trace" and isinstance(data, dict):
                step.title = f"Tool: {data.get('toolName', 'unknown')}"
                step.result = data
            elif event_name == "token" and isinstance(data, str):
                step.result = {"token": data}
            elif event_name == "done":
                received_done = True
                if isinstance(data, dict):
                    plan.task_id = str(data.get("id") or payload.get("taskId") or plan.task_id)
                    step.result = data
            elif event_name == "error":
                details = data if isinstance(data, dict) else payload
                final_error = str(details.get("message") or "Backend task failed.")
                step.result = {"error": final_error}
            if on_step_callback:
                on_step_callback(step)

        actual_task_id, stream_error = self.client.stream_chat(plan.goal, on_event)
        if actual_task_id:
            plan.task_id = actual_task_id
        if stream_error:
            final_error = stream_error

        if received_done and not final_error:
            step.status = "completed"
            plan.status = "completed"
        else:
            step.status = "failed"
            plan.status = "failed"
            step.result = {"error": final_error or "Backend stream ended without a completion event."}
        if on_step_callback:
            on_step_callback(step)
        return plan


agent_core = AutonomousAgentCore()
