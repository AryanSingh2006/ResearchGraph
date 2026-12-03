import asyncio
import sys
import textwrap
import time
from pathlib import Path

import pytest

from app import sandbox
from conftest import run_script

pytestmark = pytest.mark.skipif(not sys.platform.startswith("linux"), reason="resource limits need Linux")


def _alive(pid: int) -> bool:
    status = Path(f"/proc/{pid}/status")
    if not status.exists():
        return False
    # a killed child may linger as a zombie until something reaps it; that is not a running process
    return "State:\tZ" not in status.read_text()


def test_timeout_kills_the_whole_process_group(client, temp_root):
    script = textwrap.dedent("""
        import subprocess, sys, time
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        print(child.pid, flush=True)
        while True:
            time.sleep(0.1)
    """)
    started = time.monotonic()
    stdout, stderr, result = run_script(client, script, timeoutSeconds=2)
    assert time.monotonic() - started < 10
    assert result["timedOut"] is True
    assert result["exitCode"] != 0
    assert result["metrics"] is None
    assert "time limit" in result["error"]
    assert any("time limit" in line for line in stderr)
    time.sleep(0.2)
    assert not _alive(int(stdout[0]))
    assert list(temp_root.iterdir()) == []


def test_memory_limit(client):
    script = "data = bytearray(1024 * 1024 * 1024)\nprint('allocated')\n"
    stdout, stderr, result = run_script(client, script, memoryMb=256)
    assert "allocated" not in stdout
    assert result["exitCode"] != 0
    assert any("MemoryError" in line for line in stderr) or result["exitCode"] == -9


def test_numpy_works_within_default_memory(client):
    script = "import numpy as np\nprint(int(np.ones((500, 500)).sum()))\n"
    stdout, stderr, result = run_script(client, script)
    assert result["exitCode"] == 0, stderr
    assert stdout == ["250000"]


def test_file_size_limit(client):
    script = textwrap.dedent("""
        try:
            with open("big.bin", "wb") as f:
                f.write(b"0" * (60 * 1024 * 1024))
        except OSError as e:
            print("blocked", type(e).__name__)
    """)
    stdout, _, result = run_script(client, script)
    assert stdout and stdout[0].startswith("blocked")


def test_runs_are_one_at_a_time():
    script = "import time\ntime.sleep(1)\n"

    async def one():
        started = time.monotonic()
        async for event in sandbox.run(sandbox.RunSpec(script=script, timeout_seconds=10)):
            last = event
        return started, time.monotonic(), last

    async def both():
        return await asyncio.gather(one(), one())

    (s1, e1, r1), (s2, e2, r2) = asyncio.run(both())
    assert r1["exitCode"] == 0 and r2["exitCode"] == 0
    # the two runs must not overlap
    assert max(e1, e2) - min(s1, s2) >= 2.0
