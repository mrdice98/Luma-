"""Interactive CLI backed by LUMA's shared agent, task, and trading services."""

import json
import os
from pathlib import Path
from urllib.parse import quote

from prompt_toolkit import PromptSession
from prompt_toolkit.completion import FuzzyCompleter, WordCompleter
from prompt_toolkit.styles import Style
from rich.console import Console
from rich.prompt import Confirm
from rich.table import Table

from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.cli.banner import render_luma_banner
from luma_core.cli.commands import SLASH_COMMANDS, search_commands
from luma_core.cli.setup_wizard import run_setup_wizard
from luma_core.doctor.checker import run_doctor_checks
from luma_core.engine.orchestrator import AgentPlan, AgentStep, agent_core
from luma_core.tools.base import registry

console = Console()
client = LumaBackendClient()


def _show_json(title: str, data):
    console.print(f"\n[bold grey78]{title}[/]")
    console.print_json(json.dumps(data, ensure_ascii=False, default=str))


def display_cmds_table(query: str = ""):
    commands = search_commands(query)
    if not commands:
        console.print(f"[yellow]No implemented commands match '{query}'.[/]")
        return
    table = Table(title="Available LUMA Commands", border_style="grey39", header_style="bold grey78")
    table.add_column("Command", style="cyan", width=16)
    table.add_column("Category", style="grey70", width=12)
    table.add_column("Description", style="white")
    for command in commands:
        table.add_row(command.name, command.category, command.description)
    console.print(table)
    console.print("[dim]Use Tab to complete command names; search with /cmds <word>.[/]")


def _run_local_tool(tool_name: str, **kwargs):
    result = registry.execute(tool_name, **kwargs)
    _show_json(tool_name, result)


def _dispatch_slash_command(command: str, argument: str) -> bool:
    """Run a real CLI or backend operation; return False to exit the session."""
    global client
    try:
        if command in {"/exit", "/quit"}:
            console.print("[dim grey70]Leaving LUMA.[/]")
            return False
        if command in {"/help", "/cmds", "/"}:
            display_cmds_table(argument)
        elif command == "/clear":
            console.clear()
            render_luma_banner()
        elif command == "/status":
            render_luma_banner()
        elif command == "/doctor":
            run_doctor_checks()
        elif command == "/setup":
            run_setup_wizard()
            client = LumaBackendClient()
            agent_core.client = client
        elif command == "/providers":
            providers = client.get("/api/platform/providers").get("providers", [])
            _show_json("AI providers (backend report)", providers)
        elif command == "/models":
            providers = client.get("/api/platform/providers").get("providers", [])
            models = [
                {"provider": provider.get("name"), **model}
                for provider in providers if provider.get("status") == "connected"
                for model in provider.get("discoveredModels", [])
            ]
            _show_json("Models discovered from connected providers", models)
        elif command == "/agents":
            _show_json("Agents", client.get("/api/platform/agents").get("agents", []))
        elif command == "/tasks":
            _show_json("Persistent tasks", client.get("/api/platform/tasks").get("tasks", []))
        elif command in {"/stop", "/pause", "/resume"}:
            if not argument:
                console.print(f"[yellow]Usage: {command} <task_id>[/]")
            else:
                action = {"/stop": "cancel", "/pause": "pause", "/resume": "resume"}[command]
                if action == "cancel" and not Confirm.ask(f"Cancel task {argument}?", default=False):
                    return True
                task_id = quote(argument, safe="")
                _show_json(f"Task {action}", client.post(f"/api/platform/tasks/{task_id}/{action}"))
        elif command == "/tools":
            _show_json("Tools registered in this CLI process", [
                {
                    **tool.model_dump(exclude={"parameters", "output_schema"}),
                    "input_schema": tool.input_schema,
                    "method": "execute",
                }
                for tool in registry.list_tools()
            ])
        elif command == "/computer":
            _show_json("Computer-use state", client.get("/api/platform/computer/state"))
        elif command == "/screenshot":
            result = client.post("/api/platform/computer/screenshot")
            _show_json("Screenshot request", result)
        elif command == "/workspace":
            workspace = Path(os.environ.get("LUMA_WORKSPACE", Path.cwd())).resolve()
            console.print(f"[bold]Authorized workspace:[/] {workspace}")
        elif command == "/files":
            workspace = Path(os.environ.get("LUMA_WORKSPACE", Path.cwd())).resolve()
            entries = sorted(
                ({"name": item.name, "type": "directory" if item.is_dir() else "file"} for item in workspace.iterdir()),
                key=lambda item: (item["type"] != "directory", item["name"].lower()),
            )
            _show_json(f"Workspace entries: {workspace}", entries[:200])
        elif command == "/terminal":
            if not argument:
                console.print("[yellow]Usage: /terminal <command>[/]")
            elif Confirm.ask(f"Run this command inside the authorized workspace?\n{argument}", default=False):
                _run_local_tool("terminal_execute", command=argument, approved=True)
            else:
                console.print("[dim]Command not run.[/]")
        elif command == "/python":
            if not argument:
                console.print("[yellow]Usage: /python <code>[/]")
            elif Confirm.ask("Run this Python code as your current Windows user?", default=False):
                _run_local_tool("python_execute", code=argument, approved=True)
            else:
                console.print("[dim]Code not run.[/]")
        elif command == "/repair":
            _show_json("Backend project diagnosis", client.post("/api/platform/repair/diagnose"))
        elif command == "/market":
            if not argument:
                console.print("[yellow]Usage: /market <symbol>[/]")
            else:
                _show_json("Market quote", client.get("/api/platform/market/quote", params={"symbol": argument}))
        elif command == "/portfolio":
            _show_json("Paper account", client.get("/api/platform/paper"))
        elif command == "/bots":
            _show_json("Trading bots", client.get("/api/platform/bots").get("bots", []))
        else:
            console.print(f"[yellow]Unknown command: {command}. Type /cmds to see implemented commands.[/]")
    except BackendError as exc:
        console.print(f"[red]Backend request failed: {exc}[/]")
    except OSError as exc:
        console.print(f"[red]Workspace operation failed: {exc}[/]")
    return True


def _show_agent_step(step: AgentStep):
    if step.status == "in_progress" and step.result is None:
        console.print("[dim grey70]Submitting task to the shared LUMA backend...[/]")
    elif isinstance(step.result, dict) and isinstance(step.result.get("token"), str):
        console.print(step.result["token"], end="", markup=False, highlight=False)
    elif isinstance(step.result, dict) and "toolName" in step.result:
        console.print(f"\n[cyan][TOOL] {step.result.get('toolName')}[/] {step.result.get('summary', '')}")
    elif step.title.startswith("Agent status:"):
        console.print(f"[grey70][{step.agent}] {step.title}[/]")
    elif step.status == "completed":
        console.print("\n[green]Backend reported task completion.[/]")
    elif step.status == "failed":
        error = step.result.get("error", "Task failed.") if isinstance(step.result, dict) else "Task failed."
        console.print(f"\n[red]Task failed: {error}[/]")


def run_interactive_session():
    """Start a persistent terminal session with real backend task streaming."""
    render_luma_banner()
    completer = FuzzyCompleter(WordCompleter(
        [command.name for command in SLASH_COMMANDS],
        sentence=True,
        ignore_case=True,
    ))
    session = PromptSession(
        completer=completer,
        style=Style.from_dict({"prompt": "bold #A0A0A0"}),
    )

    while True:
        try:
            user_input = session.prompt([("class:prompt", "> ")]).strip()
            if not user_input:
                continue
            if user_input.startswith("/"):
                parts = user_input.split(maxsplit=1)
                command = parts[0].lower()
                argument = parts[1] if len(parts) > 1 else ""
                if not _dispatch_slash_command(command, argument):
                    break
                continue

            plan = agent_core.plan_task(user_input)
            try:
                agent_core.execute_plan(plan, on_step_callback=_show_agent_step)
            except KeyboardInterrupt:
                if not plan.task_id.startswith("cli_"):
                    try:
                        client.post(f"/api/platform/tasks/{quote(plan.task_id, safe='')}/cancel")
                        console.print(f"\n[yellow]Cancellation requested for task {plan.task_id}.[/]")
                    except BackendError as exc:
                        console.print(f"\n[red]Could not cancel task {plan.task_id}: {exc}[/]")
                else:
                    console.print("\n[yellow]Interrupted before a backend task ID was received.[/]")
        except (KeyboardInterrupt, EOFError):
            console.print("\n[dim grey70]Leaving LUMA.[/]")
            break
        except Exception as exc:
            console.print(f"[red]CLI error: {exc}[/]")
