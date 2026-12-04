import json
import os
from pathlib import Path

import pytest

from app import allowlist, sandbox


# allowlist


@pytest.mark.parametrize("raw, expected", [
    ("numpy", "numpy"),
    ("Scikit-Learn", "scikit-learn"),
    ("scikit_learn", "scikit-learn"),
    ("zope.interface", "zope-interface"),
    ("  Some__Odd-._Name  ", "some-odd-name"),
])
def test_normalize(raw, expected):
    assert allowlist.normalize(raw) == expected


def test_load_reads_pins_and_skips_comments(tmp_path):
    file = tmp_path / "allow.txt"
    file.write_text(
        "# header comment\n"
        "\n"
        "numpy==2.2.6\n"
        "Scikit_Learn == 1.6.1   # trailing comment\n"
        "   \n"
        "pkg.with.dots==1.0rc1\n",
        encoding="utf-8",
    )
    assert allowlist.load(file) == {
        "numpy": "2.2.6",
        "scikit-learn": "1.6.1",
        "pkg-with-dots": "1.0rc1",
    }


@pytest.mark.parametrize("line", ["numpy", "numpy>=2.0", "numpy==", "-e git+https://x/y", "==1.0"])
def test_load_rejects_unpinned_lines(tmp_path, line):
    file = tmp_path / "allow.txt"
    file.write_text(f"pandas==2.2.3\n{line}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Bad line"):
        allowlist.load(file)


def test_load_default_file_is_the_shipped_allowlist():
    pinned = allowlist.load()
    assert pinned["numpy"]
    assert pinned["scikit-learn"]
    assert all(name == allowlist.normalize(name) for name in pinned)


def test_not_allowed_uses_normalized_names(tmp_path, monkeypatch):
    file = tmp_path / "allow.txt"
    file.write_text("scikit-learn==1.6.1\nnumpy==2.2.6\n", encoding="utf-8")
    monkeypatch.setattr(allowlist, "ALLOWLIST_FILE", file)
    assert allowlist.not_allowed(["Scikit_Learn", "numpy", "requests", "torch"]) == ["requests", "torch"]
    assert allowlist.not_allowed([]) == []


def test_installed_version_finds_normal_packages():
    assert allowlist.installed_version("pytest") == pytest.__version__


def test_installed_version_unknown_package(tmp_path, monkeypatch):
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", tmp_path / "missing")
    assert allowlist.installed_version("surely-not-a-real-package-xyz") is None


def _fake_dist(site: Path, name: str, version: str) -> None:
    info = site / f"{name.replace('-', '_')}-{version}.dist-info"
    info.mkdir(parents=True)
    (info / "METADATA").write_text(f"Metadata-Version: 2.1\nName: {name}\nVersion: {version}\n", encoding="utf-8")


def test_installed_version_looks_in_extra_site_dir(tmp_path, monkeypatch):
    _fake_dist(tmp_path, "Fake-Rg-Pkg", "3.1.4")
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", tmp_path)
    assert allowlist.installed_version("fake_rg_pkg") == "3.1.4"
    assert allowlist.installed_version("other-rg-pkg") is None


def test_installed_only_reports_allowlisted_packages_that_exist(tmp_path, monkeypatch):
    file = tmp_path / "allow.txt"
    file.write_text("fake-rg-pkg==3.1.4\nabsent-rg-pkg==1.0\n", encoding="utf-8")
    site = tmp_path / "site"
    _fake_dist(site, "fake-rg-pkg", "3.1.4")
    monkeypatch.setattr(allowlist, "ALLOWLIST_FILE", file)
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", site)
    assert allowlist.installed() == {"fake-rg-pkg": "3.1.4"}


def test_ensure_installed_does_nothing_when_all_present(monkeypatch):
    def no_subprocess(*args, **kwargs):
        raise AssertionError("pip should not run")

    monkeypatch.setattr(allowlist.subprocess, "run", no_subprocess)
    monkeypatch.setattr(allowlist, "installed_version", lambda name: "1.0")
    assert allowlist.ensure_installed(["numpy", "pandas"]) is None


class _Proc:
    def __init__(self, returncode, stdout="", stderr=""):
        self.returncode = returncode
        self.stdout = stdout
        self.stderr = stderr


def test_ensure_installed_pins_missing_packages_from_wheelhouse(tmp_path, monkeypatch):
    file = tmp_path / "allow.txt"
    file.write_text("numpy==2.2.6\nscikit-learn==1.6.1\n", encoding="utf-8")
    calls = []

    def fake_run(cmd, **kwargs):
        calls.append(cmd)
        return _Proc(0)

    monkeypatch.setattr(allowlist, "ALLOWLIST_FILE", file)
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", tmp_path / "extra")
    monkeypatch.setattr(allowlist, "installed_version", lambda name: "2.2.6" if name == "numpy" else None)
    monkeypatch.setattr(allowlist.subprocess, "run", fake_run)

    assert allowlist.ensure_installed(["numpy", "Scikit_Learn"]) is None
    assert (tmp_path / "extra").is_dir()
    cmd = calls[0]
    assert "--no-index" in cmd
    assert cmd[cmd.index("--find-links") + 1] == allowlist.WHEELS_DIR
    assert cmd[cmd.index("--target") + 1] == str(tmp_path / "extra")
    assert cmd[-1] == "scikit-learn==1.6.1"
    assert "numpy==2.2.6" not in cmd


def test_ensure_installed_reports_pip_failure(tmp_path, monkeypatch):
    file = tmp_path / "allow.txt"
    file.write_text("pandas==2.2.3\n", encoding="utf-8")
    stderr = "line one\nline two\nline three\nERROR: No matching distribution found for pandas==2.2.3\n"
    monkeypatch.setattr(allowlist, "ALLOWLIST_FILE", file)
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", tmp_path / "extra")
    monkeypatch.setattr(allowlist, "installed_version", lambda name: None)
    monkeypatch.setattr(allowlist.subprocess, "run", lambda cmd, **kw: _Proc(1, stderr=stderr))

    message = allowlist.ensure_installed(["pandas"])
    assert message.startswith("Could not install pandas==2.2.3: ")
    assert "No matching distribution" in message
    assert "line one" not in message


# sandbox.read_metrics


def test_read_metrics_good_file(tmp_path):
    file = tmp_path / "metrics.json"
    file.write_text(json.dumps({"accuracy": 0.91, "loss": 0.2, "nested": {"k": [1, 2]}}), encoding="utf-8")
    assert sandbox.read_metrics(file) == {"accuracy": 0.91, "loss": 0.2, "nested": {"k": [1, 2]}}


def test_read_metrics_missing_file(tmp_path):
    assert sandbox.read_metrics(tmp_path / "nope.json") is None


def test_read_metrics_directory_is_ignored(tmp_path):
    assert sandbox.read_metrics(tmp_path) is None


@pytest.mark.parametrize("content", [
    "not json",
    '{"accuracy": 0.9, "loss":',  # script died halfway through writing
    "",
    "[1, 2, 3]",
    '"just a string"',
    "42",
    "null",
])
def test_read_metrics_bad_or_partial_file(tmp_path, content):
    file = tmp_path / "metrics.json"
    file.write_text(content, encoding="utf-8")
    assert sandbox.read_metrics(file) is None


def test_read_metrics_bad_encoding(tmp_path):
    file = tmp_path / "metrics.json"
    file.write_bytes(b'{"a": "\xff\xfe"}')
    assert sandbox.read_metrics(file) is None


def test_read_metrics_size_cap(tmp_path, monkeypatch):
    file = tmp_path / "metrics.json"
    file.write_text(json.dumps({"blob": "x" * 200}), encoding="utf-8")
    monkeypatch.setattr(sandbox, "MAX_METRICS_BYTES", 100)
    assert sandbox.read_metrics(file) is None
    monkeypatch.setattr(sandbox, "MAX_METRICS_BYTES", 10_000)
    assert sandbox.read_metrics(file) == {"blob": "x" * 200}


# sandbox.build_env


def _env(tmp_path):
    work = tmp_path / "work"
    return work, sandbox.build_env(work, work / ".site", work / "params.json", work / "metrics.json")


def test_build_env_drops_secrets(tmp_path, monkeypatch):
    for key in ["SECRET_TOKEN", "GEMINI_API_KEY", "AWS_SECRET_ACCESS_KEY", "DATABASE_URL",
                "JWT_SECRET", "HTTP_PROXY", "HTTPS_PROXY", "PYTHONSTARTUP", "PYTHONHOME"]:
        monkeypatch.setenv(key, "do-not-leak")
    _, env = _env(tmp_path)
    assert "do-not-leak" not in env.values()
    for key in env:
        assert "SECRET" not in key and "TOKEN" not in key and "PROXY" not in key.upper()


def test_build_env_keeps_what_scripts_need(tmp_path, monkeypatch):
    monkeypatch.setenv("PATH", "/custom/bin")
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", tmp_path / "no-extra")
    work, env = _env(tmp_path)
    assert env["PATH"] == "/custom/bin"
    assert env["HOME"] == str(work)
    assert env["TMPDIR"] == str(work)
    assert env["PYTHONPATH"] == str(work / ".site")
    assert env["RG_PARAMS_FILE"] == str(work / "params.json")
    assert env["RG_METRICS_FILE"] == str(work / "metrics.json")
    assert env["MPLBACKEND"] == "Agg"
    assert env["MPLCONFIGDIR"] == str(work / ".mpl")
    assert env["PYTHONHASHSEED"] == "0"
    assert env["PYTHONIOENCODING"] == "utf-8"
    for key in ["OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"]:
        assert env[key] == "1"
    assert all(isinstance(v, str) for v in env.values())


def test_build_env_default_path_when_unset(tmp_path, monkeypatch):
    monkeypatch.delenv("PATH", raising=False)
    _, env = _env(tmp_path)
    assert env["PATH"] == "/usr/local/bin:/usr/bin:/bin"


def test_build_env_adds_extra_site_dir_when_present(tmp_path, monkeypatch):
    extra = tmp_path / "extra"
    extra.mkdir()
    monkeypatch.setattr(allowlist, "EXTRA_SITE_DIR", extra)
    work, env = _env(tmp_path)
    assert env["PYTHONPATH"] == os.pathsep.join([str(work / ".site"), str(extra)])


# sandbox._limits


class _FakeResource:
    RLIMIT_AS = "AS"
    RLIMIT_CPU = "CPU"
    RLIMIT_FSIZE = "FSIZE"
    RLIMIT_NPROC = "NPROC"
    RLIMIT_CORE = "CORE"

    def __init__(self):
        self.set = {}

    def setrlimit(self, which, limits):
        self.set[which] = limits


def test_limits_values(monkeypatch):
    fake = _FakeResource()
    monkeypatch.setattr(sandbox, "resource", fake)
    apply = sandbox._limits(timeout_seconds=30, memory_mb=512)
    assert fake.set == {}  # nothing happens until the child calls it
    apply()
    assert fake.set == {
        "AS": (512 * 1024 * 1024, 512 * 1024 * 1024),
        "CPU": (35, 36),
        "FSIZE": (sandbox.MAX_FILE_BYTES, sandbox.MAX_FILE_BYTES),
        "NPROC": (sandbox.MAX_PROCESSES, sandbox.MAX_PROCESSES),
        "CORE": (0, 0),
    }


def test_log_event_shape():
    assert sandbox.log_event("stdout", "hi") == {"type": "log", "stream": "stdout", "line": "hi"}
