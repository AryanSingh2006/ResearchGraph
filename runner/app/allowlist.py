import os
import re
import subprocess
import sys
from importlib import metadata
from pathlib import Path

ALLOWLIST_FILE = Path(os.environ.get("RG_ALLOWLIST", Path(__file__).resolve().parent.parent / "allowlist.txt"))
WHEELS_DIR = os.environ.get("RG_WHEELS_DIR", "/wheels")
# packages installed at run time go here, because the image itself is read-only
EXTRA_SITE_DIR = Path(os.environ.get("RG_EXTRA_SITE", "/tmp/rg-site-packages"))

_LINE = re.compile(r"^([A-Za-z0-9][A-Za-z0-9._-]*)\s*==\s*([A-Za-z0-9.+!-]+)$")


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name.strip()).lower()


def load(path: Path = None) -> dict[str, str]:
    """Package name (normalized) -> pinned version."""
    pinned = {}
    for raw in Path(path or ALLOWLIST_FILE).read_text(encoding="utf-8").splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        match = _LINE.match(line)
        if not match:
            raise ValueError(f"Bad line in allowlist: {raw}")
        pinned[normalize(match.group(1))] = match.group(2)
    return pinned


def installed_version(name: str) -> str | None:
    try:
        return metadata.version(name)
    except metadata.PackageNotFoundError:
        pass
    if EXTRA_SITE_DIR.is_dir():
        for dist in metadata.distributions(path=[str(EXTRA_SITE_DIR)]):
            if normalize(dist.metadata["Name"] or "") == normalize(name):
                return dist.version
    return None


def installed() -> dict[str, str]:
    versions = {}
    for name in load():
        version = installed_version(name)
        if version is not None:
            versions[name] = version
    return versions


def not_allowed(packages: list[str]) -> list[str]:
    pinned = load()
    return [name for name in packages if normalize(name) not in pinned]


def ensure_installed(packages: list[str]) -> str | None:
    """Installs missing allowlisted packages from the local wheelhouse. Returns an error message or None."""
    pinned = load()
    missing = [f"{normalize(p)}=={pinned[normalize(p)]}" for p in packages if installed_version(p) is None]
    if not missing:
        return None
    EXTRA_SITE_DIR.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, "-m", "pip", "install", "--no-index", "--find-links", WHEELS_DIR,
           "--target", str(EXTRA_SITE_DIR), "--disable-pip-version-check", "--no-input", *missing]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    if proc.returncode != 0:
        tail = (proc.stderr or proc.stdout).strip().splitlines()[-3:]
        return "Could not install " + ", ".join(missing) + ": " + " ".join(tail)
    return None
