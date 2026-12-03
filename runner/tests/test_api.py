import textwrap

from app import allowlist
from conftest import run_script


def test_health(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_packages_lists_allowlisted_versions(client):
    body = client.get("/packages").json()
    assert body["python"].startswith("3.")
    pinned = allowlist.load()
    assert set(body["packages"]) <= set(pinned)
    assert "numpy" in body["packages"]
    assert body["packages"]["numpy"] == pinned["numpy"]


def test_check_good_script(client):
    script = "import numpy as np\nfrom sklearn.datasets import make_moons\nimport os.path\nprint(np.zeros(2))\n"
    body = client.post("/check", json={"script": script}).json()
    assert body["ok"] is True
    assert body["imports"] == ["numpy", "os", "sklearn"]


def test_check_syntax_error(client):
    body = client.post("/check", json={"script": "def broken(:\n    pass\n"}).json()
    assert body["ok"] is False
    assert "SyntaxError" in body["error"]
    assert "line 1" in body["error"]
    assert body["imports"] == []


def test_check_ignores_relative_imports(client):
    body = client.post("/check", json={"script": "from . import x\nimport pandas.io\n"}).json()
    assert body["imports"] == ["pandas"]


def test_successful_run_returns_logs_and_metrics(client):
    script = textwrap.dedent("""
        import json, os, sys
        params = json.load(open(os.environ["RG_PARAMS_FILE"]))
        for i in range(3):
            print(f"epoch {i} lr={params['lr']}")
        print("a warning", file=sys.stderr)
        with open(os.environ["RG_METRICS_FILE"], "w") as f:
            json.dump({"accuracy": 0.9, "lr": params["lr"]}, f)
    """)
    stdout, stderr, result = run_script(client, script, params={"lr": 0.01})
    assert stdout == ["epoch 0 lr=0.01", "epoch 1 lr=0.01", "epoch 2 lr=0.01"]
    assert stderr == ["a warning"]
    assert result["exitCode"] == 0
    assert result["timedOut"] is False
    assert result["error"] is None
    assert result["metrics"] == {"accuracy": 0.9, "lr": 0.01}
    assert result["durationMs"] >= 0
    assert result["environment"]["python"].startswith("3.11")
    assert "numpy" in result["environment"]["packages"]


def test_numpy_experiment_runs(client):
    script = textwrap.dedent("""
        import json, os
        import numpy as np
        from sklearn.datasets import make_moons
        X, y = make_moons(n_samples=200, noise=0.2, random_state=0)
        w = np.linalg.lstsq(np.c_[X, np.ones(len(X))], y, rcond=None)[0]
        pred = (np.c_[X, np.ones(len(X))] @ w > 0.5).astype(int)
        acc = float((pred == y).mean())
        print("accuracy", round(acc, 3))
        json.dump({"accuracy": acc}, open(os.environ["RG_METRICS_FILE"], "w"))
    """)
    _, stderr, result = run_script(client, script, packages=["numpy", "scikit-learn"])
    assert result["exitCode"] == 0, stderr
    assert 0.5 < result["metrics"]["accuracy"] <= 1.0


def test_missing_or_invalid_metrics_give_null(client):
    _, _, result = run_script(client, "print('no metrics')")
    assert result["metrics"] is None
    script = "import os\nopen(os.environ['RG_METRICS_FILE'], 'w').write('not json')\n"
    _, _, result = run_script(client, script)
    assert result["exitCode"] == 0
    assert result["metrics"] is None


def test_script_exception_goes_to_stderr(client):
    stdout, stderr, result = run_script(client, "print('before')\nraise ValueError('bad input')\n")
    assert stdout == ["before"]
    assert any("ValueError: bad input" in line for line in stderr)
    assert result["exitCode"] != 0
    assert result["timedOut"] is False


def test_package_not_allowed_is_rejected_without_running(client, temp_root):
    stdout, stderr, result = run_script(client, "print('should not run')", packages=["numpy", "requests"])
    assert stdout == [] and stderr == []
    assert result["exitCode"] == -1
    assert result["error"] == "Package not allowed: requests"
    assert list(temp_root.iterdir()) == []


def test_bad_request_is_422(client):
    response = client.post("/run", json={"script": "print(1)", "timeoutSeconds": 601})
    assert response.status_code == 422


def test_long_lines_are_cut(client):
    stdout, _, result = run_script(client, "print('x' * 10000)")
    assert result["exitCode"] == 0
    assert len(stdout) == 1
    assert len(stdout[0]) < 2100
    assert stdout[0].endswith("[line cut]")


def test_log_lines_are_capped(client):
    stdout, stderr, result = run_script(client, "for i in range(3000):\n    print(i)\n")
    assert len(stdout) == 2000
    assert any("output limit" in line for line in stderr)
    assert result["exitCode"] == 0


def test_network_is_blocked(client):
    script = textwrap.dedent("""
        import socket, urllib.request
        try:
            urllib.request.urlopen("http://example.com", timeout=5)
        except OSError as e:
            print("urlopen:", e)
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.connect(("1.1.1.1", 80))
        except OSError as e:
            print("connect:", e)
    """)
    stdout, _, result = run_script(client, script)
    assert result["exitCode"] == 0
    assert len(stdout) == 2
    assert all("Network access is disabled in the runner" in line for line in stdout)


def test_temp_folder_is_removed(client, temp_root):
    stdout, _, result = run_script(client, "import os\nprint(os.getcwd())\nprint(os.environ['HOME'])\n")
    assert result["exitCode"] == 0
    assert stdout[0] == stdout[1]
    assert stdout[0].startswith(str(temp_root))
    assert list(temp_root.iterdir()) == []


def test_environment_is_scrubbed(client, monkeypatch):
    monkeypatch.setenv("HTTP_PROXY", "http://proxy.invalid:3128")
    monkeypatch.setenv("SECRET_TOKEN", "abc")
    script = "import os\nprint(sorted(k for k in os.environ if 'PROXY' in k.upper() or k == 'SECRET_TOKEN'))\n" \
             "print(os.environ['PYTHONHASHSEED'])\n"
    stdout, _, _ = run_script(client, script)
    assert stdout == ["[]", "0"]
