import ast
import asyncio
import json
import platform
from typing import Any, AsyncIterator

from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from . import allowlist, sandbox

MAX_SCRIPT_CHARS = 200_000

app = FastAPI(title="ResearchGraph runner", version="1.0.0")


class CheckRequest(BaseModel):
    script: str = Field(max_length=MAX_SCRIPT_CHARS)


class RunRequest(BaseModel):
    runId: str | int | None = None
    script: str = Field(max_length=MAX_SCRIPT_CHARS)
    params: dict[str, Any] = Field(default_factory=dict)
    packages: list[str] = Field(default_factory=list)
    timeoutSeconds: int = Field(default=120, ge=1, le=600)
    memoryMb: int = Field(default=768, ge=64, le=4096)


def environment() -> dict:
    return {"python": platform.python_version(), "packages": allowlist.installed()}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/packages")
def packages():
    pinned = allowlist.load()
    versions = allowlist.installed()
    return {
        "python": platform.python_version(),
        "packages": versions,
        "missing": sorted(name for name in pinned if name not in versions),
    }


@app.post("/check")
def check(request: CheckRequest):
    try:
        tree = ast.parse(request.script, filename="script.py")
    except SyntaxError as e:
        return {"ok": False, "error": f"SyntaxError: {e.msg} (line {e.lineno})", "imports": []}
    except ValueError as e:  # e.g. null bytes in the source
        return {"ok": False, "error": str(e), "imports": []}
    imports = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            imports.update(alias.name.split(".")[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            imports.add(node.module.split(".")[0])
    return {"ok": True, "error": None, "imports": sorted(imports)}


def _line(event: dict) -> bytes:
    return (json.dumps(event, ensure_ascii=False) + "\n").encode("utf-8")


def _failed(error: str) -> dict:
    return {"type": "result", "exitCode": -1, "timedOut": False, "metrics": None,
            "durationMs": 0, "environment": environment(), "error": error}


async def _stream(request: RunRequest) -> AsyncIterator[bytes]:
    rejected = allowlist.not_allowed(request.packages)
    if rejected:
        yield _line(_failed(f"Package not allowed: {rejected[0]}"))
        return
    install_error = await asyncio.to_thread(allowlist.ensure_installed, request.packages)
    if install_error:
        yield _line(_failed(install_error))
        return
    spec = sandbox.RunSpec(script=request.script, params=request.params,
                           timeout_seconds=request.timeoutSeconds, memory_mb=request.memoryMb)
    async for event in sandbox.run(spec):
        if event["type"] == "result":
            event["environment"] = environment()
        yield _line(event)


@app.post("/run")
async def run(request: RunRequest):
    return StreamingResponse(_stream(request), media_type="application/x-ndjson")
