"""First-run configuration for the local CLI."""

from rich.console import Console
from rich.prompt import Prompt

from luma_core.api.client import BackendError, LumaBackendClient, load_user_config, save_user_config

console = Console()


def run_setup_wizard():
    """Configure the backend URL without writing secrets to disk."""
    config = load_user_config()
    current_url = LumaBackendClient().base_url
    console.print("\n[bold grey70]LUMA SETUP[/]\n")
    console.print("LUMA CLI shares the existing dashboard backend. API credentials remain in the dashboard's encrypted store.")
    backend_url = Prompt.ask("Backend URL", default=current_url).strip().rstrip("/")
    try:
        backend = LumaBackendClient(backend_url)
    except BackendError as exc:
        console.print(f"[red]{exc} Configuration was not changed.[/]")
        return

    config["backend_url"] = backend_url
    saved_path = save_user_config(config)
    console.print(f"[green]Backend URL saved to {saved_path}[/]")
    try:
        result = backend.get("/api/platform/providers")
        providers = result.get("providers", [])
        connected = sum(provider.get("status") == "connected" for provider in providers)
        console.print(f"[green]Backend reachable. {connected} AI provider(s) connected.[/]")
    except BackendError as exc:
        console.print(f"[yellow]Backend is not currently reachable: {exc}[/]")
        console.print("[dim]Start LUMA with `npm run dev` and run `luma doctor` to check again.[/]")
