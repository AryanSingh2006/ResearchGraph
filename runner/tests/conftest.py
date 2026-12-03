import json

import pytest
from fastapi.testclient import TestClient

from app import sandbox
from app.main import app


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture(autouse=True)
def temp_root(tmp_path, monkeypatch):
    root = tmp_path / "runs"
    root.mkdir()
    monkeypatch.setattr(sandbox, "TEMP_ROOT", str(root))
    return root


def run_script(client, script, **extra):
    body = {"runId": "test", "script": script, **extra}
    response = client.post("/run", json=body)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/x-ndjson")
    events = [json.loads(line) for line in response.text.splitlines() if line.strip()]
    assert events[-1]["type"] == "result"
    assert all(e["type"] == "log" for e in events[:-1])
    logs = events[:-1]
    stdout = [e["line"] for e in logs if e["stream"] == "stdout"]
    stderr = [e["line"] for e in logs if e["stream"] == "stderr"]
    return stdout, stderr, events[-1]
