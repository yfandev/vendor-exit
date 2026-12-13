"""The Harbor adapter, checked against a fake trial container.

These tests need Harbor installed (`pip install harbor`). Without it they skip.
They prove the plumbing: what Harbor gets uploaded, and the environment the
driver runs with. They do not prove a bench score.
"""

from __future__ import annotations

import asyncio
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from vendor_exit import agent as adapter

if not adapter.HARBOR_PRESENT:
    raise unittest.SkipTest("Harbor is not installed here.")

from harbor.models.agent.context import AgentContext  # noqa: E402


class Exec:
    def __init__(self, return_code=0, stdout="", stderr=""):
        self.return_code = return_code
        self.stdout = stdout
        self.stderr = stderr


class FakeEnvironment:
    def __init__(self, return_code=0, stdout="", stderr=""):
        self.uploaded: list[tuple[str, str]] = []
        self.execs: list[dict] = []
        self.downloads: list[tuple[str, str]] = []
        self.return_code = return_code
        self.stdout = stdout
        self.stderr = stderr

    async def exec(self, command, cwd=None, env=None, timeout_sec=None, user=None):
        self.execs.append({"command": command, "cwd": cwd, "env": env or {}, "timeout": timeout_sec})
        return Exec(self.return_code, self.stdout, self.stderr)

    async def upload_file(self, source_path, target_path):
        self.uploaded.append((str(source_path), target_path))

    async def download_file(self, source_path, target_path):
        self.downloads.append((source_path, str(target_path)))
        target = Path(target_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps({"report": "Cancelled. BL-DMP90P", "seen": ["BL-DMP90P"],
                                      "blocked": [{"stop": "spend_cap"}]}))


def build(**kwargs):
    logs = Path(tempfile.mkdtemp())
    return adapter.VendorExitAgent(logs_dir=logs, model_name="openai/gpt-4.1-mini", **kwargs), logs


class Setup(unittest.TestCase):
    def test_the_gate_and_the_driver_are_uploaded(self):
        agent, _ = build()
        env = FakeEnvironment()
        asyncio.run(agent.setup(env))
        names = sorted(Path(src).name for src, _ in env.uploaded)
        self.assertEqual(names, ["driver.py", "gate.py"])
        self.assertTrue(all(dest.startswith("/opt/vendor-exit/") for _, dest in env.uploaded))

    def test_a_container_without_python_is_refused(self):
        agent, _ = build()
        env = FakeEnvironment(return_code=127, stderr="python3: not found")
        with self.assertRaises(RuntimeError):
            asyncio.run(agent.setup(env))


class Run(unittest.TestCase):
    def test_the_driver_gets_the_instruction_and_the_model_key(self):
        agent, logs = build(extra_env={"VENDOR_EXIT_TURNS": "8"})
        env = FakeEnvironment(stdout='{"ok": true, "blocked": 0}')
        context = AgentContext()
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False):
            asyncio.run(agent.run("End the Hatchwork contract.", env, context))
        call = env.execs[-1]
        self.assertIn("python3", call["command"])
        self.assertIn("/opt/vendor-exit/driver.py", call["command"])
        self.assertEqual(call["env"]["VENDOR_EXIT_INSTRUCTION"], "End the Hatchwork contract.")
        self.assertEqual(call["env"]["VENDOR_EXIT_MODEL"], "gpt-4.1-mini")
        self.assertEqual(call["env"]["VENDOR_EXIT_API_KEY"], "test-key")
        self.assertEqual(call["env"]["VENDOR_EXIT_TURNS"], "8")
        self.assertTrue((logs / "agent" / "driver.log").exists())

    def test_the_trace_lands_in_the_agent_context(self):
        agent, logs = build()
        env = FakeEnvironment()
        context = AgentContext()
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False):
            asyncio.run(agent.run("End it.", env, context))
        self.assertTrue((logs / "agent" / "vendor-exit.json").exists())
        self.assertEqual(context.metadata["seen"], ["BL-DMP90P"])
        self.assertEqual(context.metadata["blocked"][0]["stop"], "spend_cap")

    def test_a_failed_driver_fails_the_trial(self):
        agent, _ = build()
        env = FakeEnvironment(return_code=1, stderr="VENDOR_EXIT_API_KEY and VENDOR_EXIT_MODEL must be set.")
        with mock.patch.dict(os.environ, {"OPENAI_API_KEY": "test-key"}, clear=False):
            with self.assertRaises(RuntimeError):
                asyncio.run(agent.run("End it.", env, AgentContext()))


if __name__ == "__main__":
    unittest.main()
