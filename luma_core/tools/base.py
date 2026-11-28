"""
LUMA Tool Registry & Base Tool Specification
"""

from abc import ABC, abstractmethod
import logging
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

logger = logging.getLogger("luma.tools")


class ToolParameter(BaseModel):
    name: str
    type: str
    description: str
    required: bool = True
    default: Optional[Any] = None


class ToolSpec(BaseModel):
    name: str
    description: str
    parameters: List[ToolParameter] = Field(default_factory=list)
    output_schema: Dict[str, Any] = Field(default_factory=lambda: {
        "type": "object",
        "required": ["ok"],
        "properties": {"ok": {"type": "boolean"}},
    })
    permission_level: str = "read_only"  # read_only, normal_interaction, file_operations, terminal_operations, sensitive_operations
    timeout_seconds: int = 30
    category: str = "general"  # terminal, python, computer, market, files, repair, mcp
    status: str = "available"

    @property
    def input_schema(self) -> Dict[str, Any]:
        properties = {
            parameter.name: {
                "type": parameter.type,
                "description": parameter.description,
            }
            for parameter in self.parameters
        }
        return {
            "type": "object",
            "properties": properties,
            "required": [parameter.name for parameter in self.parameters if parameter.required],
            "additionalProperties": False,
        }


class BaseTool(ABC):
    def __init__(self, spec: ToolSpec):
        self.spec = spec

    @property
    def name(self) -> str:
        return self.spec.name

    @property
    def description(self) -> str:
        return self.spec.description

    @abstractmethod
    def execute(self, **kwargs) -> Dict[str, Any]:
        """Execute the tool with given arguments and return a JSON-serializable dict result."""
        pass


class ToolRegistry:
    def __init__(self):
        self._tools: Dict[str, BaseTool] = {}
        self._statuses: Dict[str, str] = {}

    def register(self, tool: BaseTool) -> None:
        self._tools[tool.name] = tool
        self._statuses[tool.name] = tool.spec.status

    def get(self, name: str) -> Optional[BaseTool]:
        return self._tools.get(name)

    def list_tools(self) -> List[ToolSpec]:
        return [
            tool.spec.model_copy(update={"status": self._statuses.get(tool.name, "unavailable")})
            for tool in self._tools.values()
        ]

    def set_status(self, name: str, status: str) -> bool:
        if name not in self._tools:
            return False
        self._statuses[name] = status
        return True

    @staticmethod
    def _validate_inputs(tool: BaseTool, kwargs: Dict[str, Any]) -> Optional[str]:
        for parameter in tool.spec.parameters:
            if parameter.required and parameter.name not in kwargs:
                return f"Missing required input: {parameter.name}."
            if parameter.name not in kwargs or kwargs[parameter.name] is None:
                continue
            expected = {
                "string": str,
                "boolean": bool,
                "integer": int,
                "number": (int, float),
                "object": dict,
                "array": list,
            }.get(parameter.type)
            if expected and (not isinstance(kwargs[parameter.name], expected) or (parameter.type == "integer" and isinstance(kwargs[parameter.name], bool))):
                return f"Input '{parameter.name}' must be {parameter.type}."
        return None

    def execute(self, tool_name: str, **kwargs) -> Dict[str, Any]:
        tool = self.get(tool_name)
        if not tool:
            return {"ok": False, "error": f"Tool '{tool_name}' not found in registry."}
        status = self._statuses.get(tool_name, "unavailable")
        if status != "available":
            return {"ok": False, "error": f"Tool '{tool_name}' is {status}."}
        validation_error = self._validate_inputs(tool, kwargs)
        if validation_error:
            return {"ok": False, "error": validation_error}
        try:
            result = tool.execute(**kwargs)
            if not isinstance(result, dict) or "ok" not in result:
                logger.error("Tool %s returned an invalid result shape.", tool_name)
                return {"ok": False, "error": f"Tool '{tool_name}' returned an invalid result."}
            return result
        except Exception as e:
            logger.exception("Tool %s failed.", tool_name)
            return {"ok": False, "error": str(e)}


registry = ToolRegistry()
