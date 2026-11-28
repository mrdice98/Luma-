"""LUMA command-line entry point."""

import json
import typer
from rich.console import Console

from luma_core.api.client import BackendError, LumaBackendClient
from luma_core.cli.interactive import run_interactive_session
from luma_core.cli.setup_wizard import run_setup_wizard
from luma_core.doctor.checker import run_doctor_checks
from luma_core.engine.orchestrator import AgentStep, agent_core
from luma_core.tools.base import registry

app = typer.Typer(help="LUMA agent CLI, sharing the dashboard's backend.")
console = Console()


def _show_backend(path: str, title: str, params=None):
    try:
        result = LumaBackendClient().get(path, params=params)
        console.print(f"[bold grey78]{title}[/]")
        console.print_json(json.dumps(result, ensure_ascii=False, default=str))
    except BackendError as exc:
        console.print(f"[red]{exc}[/]")
        raise typer.Exit(1) from exc


@app.callback(invoke_without_command=True)
def main(ctx: typer.Context):
    """Launch the interactive agent session without a subcommand."""
    if ctx.invoked_subcommand is None:
        run_interactive_session()


@app.command()
def doctor():
    """Run live environment and backend diagnostics."""
    if not run_doctor_checks():
        raise typer.Exit(1)


@app.command()
def setup():
    """Configure the local backend URL without storing API secrets."""
    run_setup_wizard()


@app.command()
def repair():
    """Run project diagnosis through the shared LUMA backend."""
    try:
        result = LumaBackendClient().post("/api/platform/repair/diagnose")
    except BackendError as exc:
        console.print(f"[red]Repair diagnosis unavailable: {exc}[/]")
        raise typer.Exit(1) from exc
    console.print_json(json.dumps(result, ensure_ascii=False, default=str))
    if result.get("hasErrors") is True or result.get("ok") is False:
        raise typer.Exit(1)


@app.command()
def status():
    """Display actual backend and local status."""
    from luma_core.cli.banner import render_luma_banner
    render_luma_banner()


@app.command()
def providers():
    """List providers reported by the backend."""
    _show_backend("/api/platform/providers", "AI providers")


@app.command()
def models():
    """List models discovered from connected providers."""
    try:
        providers_data = LumaBackendClient().get("/api/platform/providers").get("providers", [])
    except BackendError as exc:
        console.print(f"[red]{exc}[/]")
        raise typer.Exit(1) from exc
    result = [
        {"provider": provider.get("name"), **model}
        for provider in providers_data if provider.get("status") == "connected"
        for model in provider.get("discoveredModels", [])
    ]
    console.print_json(json.dumps(result, ensure_ascii=False, default=str))


@app.command()
def agents():
    """List agents from the shared backend."""
    _show_backend("/api/platform/agents", "Agents")


@app.command()
def tasks():
    """List persistent tasks from the shared backend."""
    _show_backend("/api/platform/tasks", "Tasks")


@app.command()
def bots():
    """List bots from the shared backend."""
    _show_backend("/api/platform/bots", "Trading bots")


@app.command()
def portfolio():
    """Show the backend's paper account."""
    _show_backend("/api/platform/paper", "Paper account")


@app.command()
def market(symbol: str = typer.Argument(..., help="Market symbol, e.g. BTC/USD")):
    """Fetch a real market quote from the backend."""
    _show_backend("/api/platform/market/quote", f"Market quote: {symbol}", {"symbol": symbol})


@app.command()
def computer():
    """Show computer-use status from the backend."""
    _show_backend("/api/platform/computer/state", "Computer-use state")


@app.command()
def tools():
    """List tools registered in the CLI process."""
    for spec in registry.list_tools():
        console.print(f"[cyan]{spec.name}[/] [{spec.status}] ({spec.permission_level}) — {spec.description}")


@app.command()
def run(prompt: str):
    """Submit one task to the shared autonomous backend."""
    plan = agent_core.plan_task(prompt)

    def show_step(step: AgentStep):
        if isinstance(step.result, dict) and isinstance(step.result.get("token"), str):
            console.print(step.result["token"], end="", markup=False, highlight=False)
        elif isinstance(step.result, dict) and "toolName" in step.result:
            console.print(f"\n[cyan][TOOL] {step.result.get('toolName')}[/] {step.result.get('summary', '')}")
        elif step.status == "failed":
            error = step.result.get("error", "Task failed.") if isinstance(step.result, dict) else "Task failed."
            console.print(f"\n[red]Task failed: {error}[/]")

    plan = agent_core.execute_plan(plan, on_step_callback=show_step)
    if plan.status != "completed":
        raise typer.Exit(1)
    console.print(f"\n[green]Backend completed task {plan.task_id}.[/]")


if __name__ == "__main__":
    app()
