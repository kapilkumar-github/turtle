"""Runs a local coding-agent CLI (Claude Code, Codex, Gemini CLI) as a plain text model.

Each call is stateless: the caller sends the whole context every time, so all
three CLIs behave the same. Agents run in an empty scratch folder with tools
off where the CLI allows it.
"""

import asyncio
import json
import re
import shutil
import tempfile
from pathlib import Path

from .settings import DATA_DIR, AgentName

AGENT_CWD = DATA_DIR / "agent-cwd"
AGENT_CWD.mkdir(parents=True, exist_ok=True)
TIMEOUT_S = 180

BINARIES: dict[str, str] = {"claude": "claude", "codex": "codex", "gemini": "gemini"}

# How to sign each CLI in again when its login has lapsed.
LOGIN_HINT = {
    "claude": "Run `claude auth login` in a terminal, then try again.",
    "codex": "Run `codex login` in a terminal, then try again.",
    "gemini": "Run `gemini` once in a terminal to sign in, then try again.",
}
_AUTH_WORDS = ("authenticat", "log in", "login", "logged in", "oauth", "api key", "unauthorized", "401")


class AgentError(RuntimeError):
    pass


def available() -> dict[str, bool]:
    return {name: shutil.which(binary) is not None for name, binary in BINARIES.items()}


def _failure(cli: str, detail: str) -> AgentError:
    detail = detail.strip()[-600:] or "no output"
    if any(w in detail.lower() for w in _AUTH_WORDS):
        return AgentError(f"{cli} is not signed in ({detail}). {LOGIN_HINT[cli]}")
    return AgentError(f"{cli} failed: {detail}")


async def _run(args: list[str], stdin: str | None) -> tuple[int, str, str]:
    """Runs a CLI; returns (exit code, stdout, stderr). Raises only if it can't run or hangs."""
    try:
        proc = await asyncio.create_subprocess_exec(
            *args,
            cwd=AGENT_CWD,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
    except FileNotFoundError:
        raise AgentError(f"`{args[0]}` is not installed or not on PATH")
    try:
        out, err = await asyncio.wait_for(
            proc.communicate(stdin.encode() if stdin is not None else None), TIMEOUT_S
        )
    except asyncio.TimeoutError:
        proc.kill()
        raise AgentError(f"`{args[0]}` did not answer within {TIMEOUT_S}s")
    return proc.returncode, out.decode(errors="replace"), err.decode(errors="replace")


async def _claude(system: str, prompt: str, model: str) -> str:
    args = [
        "claude", "-p",
        "--output-format", "json",
        "--system-prompt", system,
        "--tools", "",
        "--no-session-persistence",
        "--strict-mcp-config",
        "--setting-sources", "project",  # skip the user's hooks and plugins
    ]
    if model:
        args += ["--model", model]
    code, out, err = await _run(args, prompt)
    try:
        data = json.loads(out)
    except json.JSONDecodeError:
        raise _failure("claude", err or out)
    # claude reports errors (expired login included) in its JSON, often with a nonzero exit.
    if code != 0 or data.get("is_error"):
        raise _failure("claude", str(data.get("result") or err or "unknown error"))
    return data.get("result", "")


async def _codex(system: str, prompt: str, model: str) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        out_file = Path(tmp) / "last.txt"
        args = [
            "codex", "exec",
            "--skip-git-repo-check",
            "--sandbox", "read-only",
            "--color", "never",
            "-o", str(out_file),
        ]
        if model:
            args += ["-m", model]
        code, out, err = await _run(args + ["-"], f"{system}\n\n{prompt}")
        if code != 0:
            raise _failure("codex", err or out)
        return out_file.read_text() if out_file.exists() else ""


async def _gemini(system: str, prompt: str, model: str) -> str:
    args = ["gemini", "--output-format", "json", "-p", f"{system}\n\n{prompt}"]
    if model:
        args += ["-m", model]
    code, out, err = await _run(args, None)
    if code != 0:
        raise _failure("gemini", err or out)
    try:
        return json.loads(out).get("response", "")
    except json.JSONDecodeError:
        return out


_RUNNERS = {"claude": _claude, "codex": _codex, "gemini": _gemini}


async def ask(agent: AgentName, system: str, prompt: str, model: str = "") -> str:
    text = (await _RUNNERS[agent](system, prompt, model)).strip()
    if not text:
        raise AgentError(f"{agent} returned an empty answer")
    return text


def parse_json(text: str) -> dict:
    """Takes the first JSON object out of a model answer (tolerates code fences and prose)."""
    fenced = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.S)
    candidate = fenced.group(1) if fenced else text
    start = candidate.find("{")
    if start < 0:
        raise AgentError("agent answer had no JSON object")
    obj, _ = json.JSONDecoder().raw_decode(candidate[start:])
    if not isinstance(obj, dict):
        raise AgentError("agent answer was not a JSON object")
    return obj
