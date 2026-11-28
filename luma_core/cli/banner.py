"""Startup identity and live status for the LUMA CLI."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from rich.console import Console
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from luma_core import __version__
from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.tools.base import registry

console = Console()
LUMA_ASCII_BANNER = r"""
 _      _   _ __  __ _____
| |    | | | |  \/  |  ___|
| |    | | | | |\/| | |__
| |___ | |_| | |  | |  __|
|_____|\___/|_|  |_|_|
"""


def _read_status(client: LumaBackendClient, path: str):
    try:
        return client.get(path, timeout=2), None
    except BackendError as exc:
        return None, str(exc)


def render_luma_banner():
    """Render LUMA's identity with only states confirmed by live checks."""
    client = LumaBackendClient()
    console.print(LUMA_ASCII_BANNER, style="bold grey62", justify="center")
    console.print(Text("Autonomous AI Agent CLI", style="dim grey70"), justify="center")
    console.print()

    with ThreadPoolExecutor(max_workers=3) as executor:
        providers_future = executor.submit(_read_status, client, "/api/platform/providers")
        agents_future = executor.submit(_read_status, client, "/api/platform/agents")
        computer_future = executor.submit(_read_status, client, "/api/platform/computer/state")
        providers_result, providers_error = providers_future.result()
        agents_result, _ = agents_future.result()
        computer_result, _ = computer_future.result()

    connected = []
    if providers_result:
        connected = [item for item in providers_result.get("providers", []) if item.get("status") == "connected"]
    agents = agents_result.get("agents", []) if agents_result else []
    computer_state = computer_result.get("status", "unknown") if computer_result else "unavailable"
    if computer_result and computer_result.get("inspectionError"):
        computer_state = f"inspection failed: {computer_result['inspectionError']}"
    backend_state = "Connected" if providers_result else "Disconnected"
    provider_summary = ", ".join(item.get("name", item.get("id", "provider")) for item in connected) or "None verified"
    model_summary = ", ".join(
        str(item.get("defaultModel") or "model not selected")
        for item in connected
    ) or "None verified"
    if providers_error:
        provider_summary = "Unavailable"
        model_summary = "Unavailable"
    agent_summary = str(len(agents)) if agents_result is not None else "Unavailable"

    table = Table.grid(padding=(0, 2))
    table.add_column(style="bold grey78", justify="right")
    table.add_column(style="grey85")
    table.add_column(style="bold grey78", justify="right")
    table.add_column(style="grey85")
    table.add_row("Version:", __version__, "Backend:", backend_state)
    table.add_row("Provider(s):", provider_summary, "Model(s):", model_summary)
    table.add_row("Agents:", agent_summary, "Computer:", str(computer_state))
    table.add_row("CLI tools:", str(len(registry.list_tools())), "Trading:", "Paper only; live disabled in CLI")
    table.add_row("Workspace:", str(Path.cwd()), "MCP:", "Status available in dashboard")

    console.print(Panel(table, border_style="grey39", padding=(1, 2), title="[bold grey70] SYSTEM STATUS [/]", title_align="left"))
    console.print()
