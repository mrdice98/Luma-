"""Fail-closed Docker runner for untrusted workspace commands."""

import os
import shutil
import subprocess
import tempfile
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence


DEFAULT_IMAGE = "python:3.12-slim"
MAX_WORKSPACE_BYTES = 100 * 1024 * 1024
MAX_OUTPUT_BYTES = 64 * 1024
EXCLUDED_NAMES = {
    ".git",
    ".luma-data",
    ".venv",
    "venv",
    "node_modules",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
}
EXCLUDED_FILES = {".npmrc", ".pypirc", "credentials", "credentials.json"}
EXCLUDED_SUFFIXES = {".pem", ".key", ".p12", ".pfx"}


class SandboxUnavailable(RuntimeError):
    """Raised when an enforceable local sandbox is not available."""


class SandboxCancelled(RuntimeError):
    """Raised when an isolated command is cancelled."""


@dataclass(frozen=True)
class SandboxResult:
    exit_code: int
    output: str
    truncated: bool = False


def _docker_environment() -> dict[str, str]:
    env = {"PATH": os.environ.get("PATH", "")}
    for key in ("SYSTEMROOT", "TEMP", "TMP", "USERPROFILE"):
        if os.name == "nt" and os.environ.get(key):
            env[key] = os.environ[key]
    return env


def _validate_local_engine(docker: str, env: dict[str, str]) -> None:
    if os.environ.get("DOCKER_HOST") or os.environ.get("DOCKER_CONTEXT"):
        raise SandboxUnavailable("Remote or environment-overridden Docker contexts are not permitted.")
    try:
        context = subprocess.run(
            [docker, "context", "show"],
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        ).stdout.strip()
        endpoint = subprocess.run(
            [docker, "context", "inspect", context, "--format", "{{.Endpoints.docker.Host}}"],
            check=True,
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        ).stdout.strip().lower()
        local_prefixes = ("npipe://",) if os.name == "nt" else ("unix://",)
        if not endpoint.startswith(local_prefixes):
            raise SandboxUnavailable("Docker must use a local named-pipe or Unix-socket engine.")
        engine = subprocess.run(
            [docker, "info", "--format", "{{.OSType}}"],
            check=True,
            capture_output=True,
            text=True,
            timeout=8,
            env=env,
        ).stdout.strip().lower()
        if engine != "linux":
            raise SandboxUnavailable("The configured Docker engine must run Linux containers.")
    except SandboxUnavailable:
        raise
    except (OSError, subprocess.SubprocessError) as exc:
        raise SandboxUnavailable(f"Local Docker engine is unavailable: {exc}") from exc


def check_sandbox_available() -> tuple[bool, str]:
    docker = shutil.which("docker")
    if not docker:
        return False, "Docker is not installed."
    env = _docker_environment()
    try:
        _validate_local_engine(docker, env)
        inspect = subprocess.run(
            [docker, "image", "inspect", DEFAULT_IMAGE],
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        )
        if inspect.returncode != 0:
            return False, "The pinned sandbox image is not preloaded."
        return True, "Docker local Linux engine and pinned image are ready."
    except (OSError, SandboxUnavailable, subprocess.SubprocessError):
        return False, "Docker sandbox engine is not available or did not pass local-engine checks."


def _is_excluded(name: str, is_directory: bool) -> bool:
    lowered = name.lower()
    if lowered in EXCLUDED_NAMES:
        return True
    if is_directory:
        return False
    return (
        lowered.startswith(".env")
        or lowered in EXCLUDED_FILES
        or Path(lowered).suffix in EXCLUDED_SUFFIXES
        or "credential" in lowered
        or "secret" in lowered
    )


def _copy_workspace(source: Path, destination: Path) -> None:
    total = 0
    for current, dirs, files in os.walk(source, followlinks=False):
        dirs[:] = [name for name in dirs if not _is_excluded(name, True)]
        for name in files:
            path = Path(current, name)
            if _is_excluded(name, False) or path.is_symlink():
                continue
            try:
                total += path.stat().st_size
            except OSError as exc:
                raise SandboxUnavailable(f"Unable to inspect workspace file {path.name}.") from exc
            if total > MAX_WORKSPACE_BYTES:
                raise SandboxUnavailable("Workspace exceeds the sandbox staging limit (100 MiB).")

    for current, dirs, files in os.walk(source, followlinks=False):
        current_path = Path(current)
        relative = current_path.relative_to(source)
        target_dir = destination / relative
        target_dir.mkdir(parents=True, exist_ok=True)
        dirs[:] = [name for name in dirs if not _is_excluded(name, True)]
        for name in files:
            original = current_path / name
            if _is_excluded(name, False) or original.is_symlink():
                continue
            target = target_dir / name
            try:
                shutil.copyfile(original, target)
            except OSError as exc:
                raise SandboxUnavailable(f"Unable to stage workspace file {name}.") from exc


def run_sandboxed(
    command: Sequence[str],
    workspace: Path,
    *,
    working_directory: Path | None = None,
    timeout_seconds: int,
    image: str = DEFAULT_IMAGE,
    cancel_event: threading.Event | None = None,
) -> SandboxResult:
    if not command or any(not isinstance(part, str) or "\x00" in part for part in command):
        raise ValueError("Sandbox command must be a non-empty list of safe string arguments.")
    timeout = min(max(int(timeout_seconds), 1), 120)
    root = workspace.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("Sandbox workspace must be an existing directory.")
    cwd = (working_directory or root).resolve(strict=True)
    try:
        relative_cwd = cwd.relative_to(root)
    except ValueError as exc:
        raise ValueError("Sandbox working directory must remain inside the authorized workspace.") from exc
    if not cwd.is_dir():
        raise ValueError("Sandbox working directory must be an existing directory.")
    docker = shutil.which("docker")
    if not docker:
        raise SandboxUnavailable("Docker is not installed; refusing to run code with host permissions.")
    env = _docker_environment()
    _validate_local_engine(docker, env)

    try:
        inspect = subprocess.run(
            [docker, "image", "inspect", image],
            capture_output=True,
            text=True,
            timeout=5,
            env=env,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise SandboxUnavailable(f"Unable to verify the preloaded sandbox image: {exc}") from exc
    if inspect.returncode != 0:
        raise SandboxUnavailable(f"Sandbox image {image!r} is not available locally; automatic pulls are disabled.")

    with tempfile.TemporaryDirectory(prefix="luma-sandbox-") as temp_dir:
        if os.name != "nt":
            os.chmod(temp_dir, 0o755)
        staged = Path(temp_dir, "workspace")
        staged.mkdir()
        _copy_workspace(root, staged)
        if "," in str(staged):
            raise SandboxUnavailable("Sandbox staging path cannot contain commas.")

        container_name = f"luma-sandbox-{uuid.uuid4().hex[:16]}"
        docker_args = [
            docker, "run", "--rm", "--pull=never", "--name", container_name,
            "--network=none",
            "--read-only",
            "--memory=256m",
            "--memory-swap=256m",
            "--cpus=1",
            "--pids-limit=64",
            "--security-opt=no-new-privileges",
            "--cap-drop=ALL",
            "--user=65534:65534",
            "--mount", f"type=bind,source={staged},target=/workspace,readonly",
            "--tmpfs", "/tmp:rw,nosuid,nodev,noexec,size=64m",
            f"--workdir=/workspace/{relative_cwd.as_posix()}".rstrip("/"),
            "--env", "HOME=/tmp",
            "--env", "PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
            image,
            *command,
        ]
        try:
            process = subprocess.Popen(
                docker_args,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=False,
                env=env,
            )
        except OSError as exc:
            raise SandboxUnavailable(f"Could not start the Docker sandbox: {exc}") from exc

        output = bytearray()
        exceeded_output = threading.Event()

        def capture_output() -> None:
            assert process.stdout is not None
            while True:
                chunk = process.stdout.read(4096)
                if not chunk:
                    return
                available = MAX_OUTPUT_BYTES - len(output)
                if available > 0:
                    output.extend(chunk[:available])
                if len(chunk) > available:
                    exceeded_output.set()
                    try:
                        process.kill()
                    except OSError:
                        pass
                    return

        reader = threading.Thread(target=capture_output, daemon=True)
        reader.start()
        try:
            deadline = time.monotonic() + timeout
            while True:
                if cancel_event and cancel_event.is_set():
                    subprocess.run(
                        [docker, "kill", container_name],
                        capture_output=True,
                        timeout=5,
                        env=env,
                        check=False,
                    )
                    raise SandboxCancelled("Sandbox execution was cancelled.")
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    subprocess.run(
                        [docker, "kill", container_name],
                        capture_output=True,
                        timeout=5,
                        env=env,
                        check=False,
                    )
                    raise TimeoutError(f"Sandbox execution exceeded {timeout} seconds.")
                try:
                    exit_code = process.wait(timeout=min(0.1, remaining))
                    break
                except subprocess.TimeoutExpired:
                    continue
        finally:
            reader.join(timeout=3)
            if process.poll() is None:
                process.kill()
                process.wait(timeout=5)
            subprocess.run(
                [docker, "rm", "-f", container_name],
                capture_output=True,
                timeout=5,
                env=env,
                check=False,
            )

        text = bytes(output).decode("utf-8", errors="replace")
        return SandboxResult(
            exit_code=exit_code,
            output=text,
            truncated=exceeded_output.is_set(),
        )
