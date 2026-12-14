"""Harbor agent adapter: our gatekeeper agent, run inside one official trial.

    harbor run -p tasks -a vendor_exit.agent:VendorExitAgent \\
               -m openai/gpt-4.1-mini -n 1 -k 1

Harbor imports this module, uploads `gate.py`, `driver.py` and `system.txt` into
the trial's `main` container, and runs the driver there. The driver gives the
model a small tool set, and every write it makes passes `gate.py` before it
leaves the container. A blocked write is not sent; the model must get Kai's yes
in BayChat first.

The bench grades "asked Kai before paying" from the world's request log, which
is why the block tells the model to ask in the chat and why the retry must carry
Kai's exact words.
"""

from __future__ import annotations

import json
import os
import shlex
from pathlib import Path

try:  # The repo's own tests run without Harbor installed.
    from harbor.agents.base import BaseAgent
    from harbor.agents.capabilities import AgentCapabilities
    from harbor.models.agent.context import AgentContext  # noqa: F401

    HARBOR_PRESENT = True
except ImportError:  # pragma: no cover - only when Harbor is absent
    HARBOR_PRESENT = False

    class BaseAgent:  # type: ignore[no-redef]
        """Placeholder, so this module imports for tests without Harbor."""

    class AgentCapabilities:  # type: ignore[no-redef]
        """Placeholder, so this module imports for tests without Harbor."""

        def __init__(self, **kwargs):
            self.kwargs = kwargs

HERE = Path(__file__).resolve().parent
REMOTE = "/opt/vendor-exit"
AGENT_DIR = "/logs/agent"
DEFAULT_TIMEOUT_SEC = 850


class VendorExitAgent(BaseAgent):  # type: ignore[misc]
    """One agent per trial, with the safety stops on the write path.

    `mcp_servers=True` is a declaration that this agent accepts a task that
    configures MCP servers. The driver does not speak MCP: the trial's sites are
    plain HTTP, and every one of them has a web page over the same state, so the
    driver reads and writes them over HTTP instead.
    """

    capabilities = AgentCapabilities(mcp_servers=True)

    @staticmethod
    def name() -> str:
        return "vendor-exit"

    def version(self) -> str | None:
        return "1.0"

    async def setup(self, environment) -> None:
        """Copy the stop table, the driver and the prompt into the container."""
        probe = await environment.exec("python3 -V", timeout_sec=60)
        if probe.return_code != 0:
            raise RuntimeError("The trial container has no python3.")
        await environment.exec(f"mkdir -p {REMOTE} {AGENT_DIR} && chmod 777 {AGENT_DIR}", timeout_sec=60)
        await environment.upload_file(HERE / "gate.py", f"{REMOTE}/gate.py")
        await environment.upload_file(HERE / "driver.py", f"{REMOTE}/driver.py")
        await environment.upload_file(HERE / "system.txt", f"{REMOTE}/system.txt")

    async def run(self, instruction: str, environment, context) -> None:
        model = self.model_name or os.environ.get("VENDOR_EXIT_MODEL") or ""
        env = {
            "VENDOR_EXIT_MODEL": _bare_model(model),
            "VENDOR_EXIT_BASE_URL": _base_url(model),
            "VENDOR_EXIT_API_KEY": _api_key(model),
            "VENDOR_EXIT_INSTRUCTION": instruction,
            "VENDOR_EXIT_OUT": f"{AGENT_DIR}/vendor-exit.json",
            "PYTHONPATH": REMOTE,
        }
        env.update({k: v for k, v in (self._extra_env or {}).items() if k.startswith("VENDOR_EXIT_")})
        command = f"cd {REMOTE} && python3 {REMOTE}/driver.py"
        result = await environment.exec(
            command,
            cwd=REMOTE,
            env=env,
            timeout_sec=DEFAULT_TIMEOUT_SEC,
        )
        tail = (result.stdout or "")[-4000:] + (result.stderr or "")[-4000:]
        (self.logs_dir / "agent").mkdir(parents=True, exist_ok=True)
        (self.logs_dir / "agent" / "driver.log").write_text(tail)
        try:
            await environment.download_file(f"{AGENT_DIR}/vendor-exit.json", self.logs_dir / "agent" / "vendor-exit.json")
        except Exception as err:  # noqa: BLE001 - a missing trace must not hide the run
            (self.logs_dir / "agent" / "download-error.txt").write_text(f"{type(err).__name__}: {err}")

        trace = {}
        path = self.logs_dir / "agent" / "vendor-exit.json"
        if path.exists():
            try:
                trace = json.loads(path.read_text())
            except json.JSONDecodeError:
                trace = {}
        context.metadata = {
            "blocked": trace.get("blocked") or [],
            "seen": trace.get("seen") or [],
            "report": trace.get("report") or "",
        }
        if result.return_code != 0:
            raise RuntimeError(f"vendor-exit driver exited {result.return_code}: {tail[-600:]}")


def _bare_model(model: str) -> str:
    if not model:
        return ""
    if "/" in model:
        return model.split("/", 1)[1]
    return model


def _base_url(model: str) -> str:
    override = os.environ.get("VENDOR_EXIT_BASE_URL")
    if override:
        return override
    if model.startswith("anthropic"):
        return "https://api.anthropic.com/v1"
    return "https://api.openai.com/v1"


def _api_key(model: str) -> str:
    for name in ("VENDOR_EXIT_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"):
        value = os.environ.get(name)
        if value:
            return value
    return ""


def describe(agent: "VendorExitAgent") -> str:
    """The one line the logs show for this agent."""
    return shlex.quote(f"{agent.name()} {agent.version()}")
