import asyncio
import json
import os
import shutil
import signal
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import AsyncIterator

from . import allowlist

try:
    import resource
except ImportError:  # Windows
    resource = None

MAX_LOG_LINES = 2000
MAX_LINE_CHARS = 2000
MAX_FILE_BYTES = 50 * 1024 * 1024
MAX_PROCESSES = int(os.environ.get("RG_MAX_PROCESSES", "64"))
MAX_METRICS_BYTES = 1024 * 1024
SITECUSTOMIZE = Path(__file__).resolve().parent / "sitecustomize.py"
TEMP_ROOT = os.environ.get("RG_TEMP_ROOT") or None

# one run at a time; a second request waits here until the first is done
_run_lock = asyncio.Semaphore(1)


@dataclass
class RunSpec:
    script: str
    params: dict = field(default_factory=dict)
    timeout_seconds: int = 120
    memory_mb: int = 768


def build_env(work_dir: Path, site_dir: Path, params_file: Path, metrics_file: Path) -> dict[str, str]:
    python_path = [str(site_dir)]
    if allowlist.EXTRA_SITE_DIR.is_dir():
        python_path.append(str(allowlist.EXTRA_SITE_DIR))
    env = {
        "PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"),
        "HOME": str(work_dir),
        "TMPDIR": str(work_dir),
        "LANG": "C.UTF-8",
        "PYTHONPATH": os.pathsep.join(python_path),
        "PYTHONHASHSEED": "0",
        "PYTHONUNBUFFERED": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONIOENCODING": "utf-8",
        "MPLBACKEND": "Agg",
        "MPLCONFIGDIR": str(work_dir / ".mpl"),
        # BLAS thread pools reserve a lot of address space per thread, which trips RLIMIT_AS
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
        "MKL_NUM_THREADS": "1",
        "RG_PARAMS_FILE": str(params_file),
        "RG_METRICS_FILE": str(metrics_file),
    }
    if os.name == "nt":
        env["SYSTEMROOT"] = os.environ.get("SYSTEMROOT", "C:\\Windows")
    return env


def _limits(timeout_seconds: int, memory_mb: int):
    def apply():
        memory = memory_mb * 1024 * 1024
        resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
        resource.setrlimit(resource.RLIMIT_CPU, (timeout_seconds + 5, timeout_seconds + 6))
        resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_FILE_BYTES, MAX_FILE_BYTES))
        resource.setrlimit(resource.RLIMIT_NPROC, (MAX_PROCESSES, MAX_PROCESSES))
        resource.setrlimit(resource.RLIMIT_CORE, (0, 0))

    return apply


def _kill(proc: asyncio.subprocess.Process) -> None:
    # on POSIX the whole process group goes, so children the script started are killed too
    try:
        if os.name == "posix":
            os.killpg(proc.pid, signal.SIGKILL)
        elif proc.returncode is None:
            proc.kill()
    except (ProcessLookupError, PermissionError):
        pass


async def _pump(stream: asyncio.StreamReader, name: str, queue: asyncio.Queue) -> None:
    """Splits a byte stream into lines without trusting the script to ever print a newline."""
    buffer = b""
    dropping = False
    while True:
        chunk = await stream.read(65536)
        if not chunk:
            break
        buffer += chunk
        while True:
            cut = buffer.find(b"\n")
            if cut < 0:
                break
            line, buffer = buffer[:cut], buffer[cut + 1:]
            if not dropping:
                await queue.put((name, line))
            dropping = False
        if len(buffer) > MAX_LINE_CHARS * 4 and not dropping:
            await queue.put((name, buffer))
            buffer = b""
            dropping = True
        elif dropping:
            buffer = b""
    if buffer and not dropping:
        await queue.put((name, buffer))
    await queue.put((name, None))


def read_metrics(path: Path):
    try:
        if not path.is_file() or path.stat().st_size > MAX_METRICS_BYTES:
            return None
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return value if isinstance(value, dict) else None


def log_event(stream: str, line: str) -> dict:
    return {"type": "log", "stream": stream, "line": line}


async def run(spec: RunSpec) -> AsyncIterator[dict]:
    """Runs one script and yields log events, then one result event."""
    async with _run_lock:
        work_dir = Path(tempfile.mkdtemp(prefix="rg-run-", dir=TEMP_ROOT))
        try:
            async for event in _run_in(work_dir, spec):
                yield event
        finally:
            shutil.rmtree(work_dir, ignore_errors=True)


async def _run_in(work_dir: Path, spec: RunSpec) -> AsyncIterator[dict]:
    site_dir = work_dir / ".site"
    site_dir.mkdir()
    shutil.copyfile(SITECUSTOMIZE, site_dir / "sitecustomize.py")
    script_file = work_dir / "script.py"
    script_file.write_text(spec.script, encoding="utf-8")
    params_file = work_dir / "params.json"
    params_file.write_text(json.dumps(spec.params or {}), encoding="utf-8")
    metrics_file = work_dir / "metrics.json"

    kwargs = {}
    if os.name == "posix":
        kwargs["start_new_session"] = True
        if resource is not None:
            kwargs["preexec_fn"] = _limits(spec.timeout_seconds, spec.memory_mb)

    started = time.monotonic()
    timed_out = False
    error = None
    proc = await asyncio.create_subprocess_exec(
        sys.executable, "-s", "-u", str(script_file),
        cwd=str(work_dir),
        env=build_env(work_dir, site_dir, params_file, metrics_file),
        stdin=asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        **kwargs,
    )
    queue: asyncio.Queue = asyncio.Queue(maxsize=1000)
    pumps = [asyncio.create_task(_pump(proc.stdout, "stdout", queue)),
             asyncio.create_task(_pump(proc.stderr, "stderr", queue))]
    deadline = started + spec.timeout_seconds
    open_streams = 2
    sent = 0
    try:
        while open_streams:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                timed_out = True
                break
            try:
                name, raw = await asyncio.wait_for(queue.get(), timeout=remaining)
            except asyncio.TimeoutError:
                timed_out = True
                break
            if raw is None:
                open_streams -= 1
                continue
            sent += 1
            if sent <= MAX_LOG_LINES:
                line = raw.decode("utf-8", errors="replace").rstrip("\r")
                if len(line) > MAX_LINE_CHARS:
                    line = line[:MAX_LINE_CHARS] + " [line cut]"
                yield log_event(name, line)
            elif sent == MAX_LOG_LINES + 1:
                yield log_event("stderr", f"[runner] output limit of {MAX_LOG_LINES} lines reached, rest dropped")
        if timed_out:
            _kill(proc)
        else:
            try:
                await asyncio.wait_for(proc.wait(), timeout=max(deadline - time.monotonic(), 0.1))
            except asyncio.TimeoutError:
                timed_out = True
                _kill(proc)
        # the main process may be gone while children still hold the pipes
        _kill(proc)
        await proc.wait()
    finally:
        _kill(proc)
        for task in pumps:
            task.cancel()
        await asyncio.gather(*pumps, return_exceptions=True)

    if timed_out:
        error = f"Run stopped after the {spec.timeout_seconds} s time limit"
        yield log_event("stderr", f"[runner] {error}")
    exit_code = proc.returncode if proc.returncode is not None else -1
    if not timed_out and exit_code < 0 and -exit_code == getattr(signal, "SIGXCPU", 0):
        error = "Run stopped by the CPU time limit"
    elif not timed_out and exit_code == -getattr(signal, "SIGKILL", 9):
        error = "Run was killed, most likely by the memory limit"
    yield {
        "type": "result",
        "exitCode": exit_code,
        "timedOut": timed_out,
        "metrics": None if timed_out else read_metrics(metrics_file),
        "durationMs": int((time.monotonic() - started) * 1000),
        "error": error,
    }
