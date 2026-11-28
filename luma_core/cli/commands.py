"""Registry of CLI slash commands that have real implementations."""

from typing import List, Optional
from pydantic import BaseModel


class CommandInfo(BaseModel):
    name: str
    description: str
    usage: str
    category: str


SLASH_COMMANDS: List[CommandInfo] = [
    CommandInfo(name="/help", description="Show available commands", usage="/help", category="General"),
    CommandInfo(name="/cmds", description="Search available commands", usage="/cmds [search]", category="General"),
    CommandInfo(name="/exit", description="Exit the CLI session", usage="/exit", category="General"),
    CommandInfo(name="/clear", description="Clear the terminal", usage="/clear", category="General"),
    CommandInfo(name="/status", description="Show actual backend and workspace status", usage="/status", category="System"),
    CommandInfo(name="/providers", description="List providers reported by the backend", usage="/providers", category="AI"),
    CommandInfo(name="/models", description="List discovered models from connected providers", usage="/models", category="AI"),
    CommandInfo(name="/agents", description="List agents from the shared backend", usage="/agents", category="Agent"),
    CommandInfo(name="/tasks", description="List persistent backend tasks", usage="/tasks", category="Agent"),
    CommandInfo(name="/stop", description="Cancel a backend task", usage="/stop <task_id>", category="Agent"),
    CommandInfo(name="/pause", description="Pause a backend task", usage="/pause <task_id>", category="Agent"),
    CommandInfo(name="/resume", description="Resume a backend task", usage="/resume <task_id>", category="Agent"),
    CommandInfo(name="/tools", description="List tools registered in this CLI process", usage="/tools", category="Tools"),
    CommandInfo(name="/computer", description="Read computer-use state from the backend", usage="/computer", category="Computer"),
    CommandInfo(name="/screenshot", description="Request a screenshot from the backend", usage="/screenshot", category="Computer"),
    CommandInfo(name="/workspace", description="Show the authorized workspace", usage="/workspace", category="Files"),
    CommandInfo(name="/files", description="List entries in the current workspace directory", usage="/files", category="Files"),
    CommandInfo(name="/terminal", description="Run a human-approved command in the workspace", usage="/terminal <command>", category="Tools"),
    CommandInfo(name="/python", description="Run explicitly approved Python in a separate process", usage="/python <code>", category="Tools"),
    CommandInfo(name="/repair", description="Run the backend's project diagnosis", usage="/repair", category="System"),
    CommandInfo(name="/doctor", description="Diagnose this CLI and its backend connection", usage="/doctor", category="System"),
    CommandInfo(name="/setup", description="Configure the local backend URL", usage="/setup", category="System"),
    CommandInfo(name="/market", description="Fetch a real backend quote", usage="/market <symbol>", category="Trading"),
    CommandInfo(name="/portfolio", description="Read paper account data from the backend", usage="/portfolio", category="Trading"),
    CommandInfo(name="/bots", description="List bots from the backend", usage="/bots", category="Trading"),
]


def get_command(name: str) -> Optional[CommandInfo]:
    cmd_clean = name.strip().lower()
    if not cmd_clean.startswith("/"):
        cmd_clean = f"/{cmd_clean}"
    return next((cmd for cmd in SLASH_COMMANDS if cmd.name == cmd_clean), None)


def search_commands(query: str) -> List[CommandInfo]:
    terms = query.strip().lower().split()
    if not terms:
        return list(SLASH_COMMANDS)
    return [
        command for command in SLASH_COMMANDS
        if all(term in f"{command.name} {command.description} {command.category}".lower() for term in terms)
    ]
