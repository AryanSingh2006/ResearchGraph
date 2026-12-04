# Runner

Small FastAPI service that runs experiment scripts for ResearchGraph. The backend sends a script,
its params and the packages it needs; the runner executes it in a fresh temp folder with time,
memory and file size limits, without network access, and streams the output back as NDJSON.

## API

- `GET /health` - `{"status": "ok"}`
- `GET /packages` - Python version and the installed versions of the allowlisted packages
- `POST /check` `{script}` - `{ok, error, imports}`; parses the script and lists top-level imports
- `POST /run` `{runId, script, params, packages, timeoutSeconds, memoryMb}` - streams
  `application/x-ndjson`: one `{"type":"log", ...}` object per output line, then one
  `{"type":"result", exitCode, timedOut, metrics, durationMs, environment, error}`

Script contract: the params are in the JSON file at `$RG_PARAMS_FILE`. To report metrics the
script writes a JSON object to `$RG_METRICS_FILE`. A missing or invalid file gives `metrics: null`.

Only packages in `allowlist.txt` may be requested. They are installed in the image from a local
wheelhouse at `/wheels`; nothing is downloaded at run time. Runs happen one at a time.

The network block is done in Python (`app/sitecustomize.py`), so it stops normal library calls,
not a script that deliberately works around it. The container limits in `docker-compose.yml`
(memory, CPU, pids, read-only file system) are the outer safety net.

## Run and test

```
docker compose build runner
docker compose run --rm runner pytest
docker compose up -d runner
```

The service listens on `127.0.0.1:8000`. The limit tests only run on Linux, so run the tests in
the container rather than on Windows.

Coverage report (the app folder in the image is not writable, so the data file goes to `/tmp`):

```
docker compose run --rm -e COVERAGE_FILE=/tmp/.coverage runner pytest --cov=app --cov-report=term-missing
```

`app/sitecustomize.py` shows 0% because it only runs inside the script processes; it is covered
by `test_network_is_blocked` in `tests/test_api.py`.
