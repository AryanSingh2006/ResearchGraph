# ResearchGraph

ResearchGraph is a visual research workspace where you and a team of AI agents build one map of your research together.
Papers, web pages, datasets, code and notes become nodes on a canvas. Agents read and group them, suggest how they connect,
and turn a paper or a "what if" question into a small experiment that runs on a normal laptop CPU, fully offline.
When an experiment fails, the fix is saved to a shared Fix Library so the same error does not happen twice.
You stay in control: every risky step waits for your approval in the browser or on Telegram.


## At a glance

```mermaid
flowchart LR
    subgraph YOU["You"]
        direction TB
        U1("Browser app<br/>where you do your research")
        U3("Chrome extension<br/>sends your open tabs to the map")
        U2("Phone / Telegram<br/>check progress and approve on the go")
    end

    subgraph APP["Workspace App"]
        direction TB
        F1("Canvas<br/>your research as a visual map")
        F3("Approvals<br/>say yes or no to agent actions")
        F2("Agent panel<br/>shows what each agent is doing")
    end

    subgraph BRAIN["Brain"]
        direction TB
        B1("Controller<br/>picks the right agent for each job")
        B2("Agent team<br/>reads, links, plans, fixes, compares")
        B3("Approval gate<br/>holds risky actions until you agree")
    end

    subgraph HANDS["Hands"]
        direction TB
        H1("Experiment runner<br/>runs Python code in a safe box")
        H2("Local AI model<br/>Ollama, runs on your laptop")
    end

    subgraph MEM["Memory"]
        direction TB
        M1("Research map and results<br/>papers, notes, links, metrics")
        M2("Fix Library and timeline<br/>past fixes and every change")
    end

    U1 -->|"1 add paper"| F1
    U3 -->|"1 add tabs"| F1
    F1 -->|"1 add paper"| B1
    B1 -->|"2 assign agents"| B2
    B2 -->|"2 read and think"| H2
    B2 -->|"3 ask approval"| B3
    F3 -->|"3 approve"| B3
    U2 -->|"3 approve"| B3
    B3 -->|"4 run experiment"| H1
    H1 -->|"5 save result"| M1
    B2 -->|"5 save fix"| M2
    B1 -.->|"6 live updates"| F2

    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    classDef frontend fill:#DCEBFA,stroke:#5B8DC9,stroke-width:1px,color:#1F2933
    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef runner fill:#FFF1D6,stroke:#D4A24C,stroke-width:1px,color:#1F2933
    classDef database fill:#ECE4F7,stroke:#8C6BB8,stroke-width:1px,color:#1F2933
    class U1,U2,U3 user
    class F1,F2,F3 frontend
    class B1,B2,B3 backend
    class H1,H2 runner
    class M1,M2 database
    style YOU fill:#FAFAFA,stroke:#B0B7C3,color:#1F2933
    style APP fill:#FAFAFA,stroke:#B0B7C3,color:#1F2933
    style BRAIN fill:#FAFAFA,stroke:#B0B7C3,color:#1F2933
    style HANDS fill:#FAFAFA,stroke:#B0B7C3,color:#1F2933
    style MEM fill:#FAFAFA,stroke:#B0B7C3,color:#1F2933
```

Pink = you, blue = web app, green = server and agents, yellow = runner and AI model, purple = database.
Follow the numbers 1 to 6.

## Stack

| Part | Tech |
|---|---|
| Frontend | React 18, Vite, TypeScript, React Flow (@xyflow/react), Zustand, TanStack Query, Tailwind CSS, axios |
| Backend | Spring Boot 3, Java 21 (virtual threads), Spring Security + JWT, Spring Data JPA, Liquibase, WebSocket (STOMP) |
| Runner | Python 3.11, FastAPI, runs experiment scripts with time and memory limits |
| Database | PostgreSQL 16 with pgvector |
| AI model | Ollama on the local CPU by default, Gemini optional |
| Infra | Docker Compose, one Dockerfile per service |

## Features

- Visual canvas for papers, pages, datasets, code and notes, with groups, links, tags and notes
- Automatic topic clustering and suggested links you can accept, edit or reject
- Search across pages, notes, tags and topics, with graph, topic, list and grid views
- A team of agents (Reader, Scout, Librarian, Linker, Planner, EnvSetup, Runner, Debugger, Critic) picked by a Controller
- Agent reputation: scores from your feedback, weak agents retired or merged, specialists spawned for repeated jobs
- Self-healing experiments: error classifier, fix playbook and a Fix Library reused across workspaces
- Reproducibility card: reported vs obtained metrics with the gap explained
- "What if" re-runs and next-best-experiment suggestions
- Live agent feed with pause, approve, reject and redirect
- Telegram bot for status and approvals from your phone
- Chrome extension to send all open tabs to a workspace
- Replayable timeline of how the map changed
- Workspaces, sharing with roles, export to Markdown, PDF and JSON
- Runs fully offline on an 8 GB laptop

## Docs

- [Architecture](docs/ARCHITECTURE.md): services, modules, agents, API, data model
- [Workflow](docs/WORKFLOW.md): how it works step by step, in plain words

## How to run

So far there is the database, the backend API (auth, workspaces and sharing, the research map, the agent engine
with approvals and live feed, the language-model agents, and the experiment loop with the runner) and the web app.
The steps below run both from source; to run everything in containers, see
[Run everything in Docker](#run-everything-in-docker).

Needs: Docker Desktop, JDK 21 (`JAVA_HOME` pointing at it) and Node.js 20 or newer for the web app.
Run every command from the repo root (the folder with `docker-compose.yml`).
The backend reads `.env` from the folder it is started in, which is always the repo root.

1. Copy the env file, then set your own database password and a `JWT_SECRET` of at least 32 characters
   (the backend will not start without it). This generates one:

   ```powershell
   copy .env.example .env
   ```

   ```powershell
   $b = New-Object byte[] 48; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
   ```

2. Start PostgreSQL (with pgvector), Ollama (the local language model, CPU only) and the experiment runner.
   The first start builds the runner image (a few minutes):

   ```powershell
   docker compose up -d postgres ollama runner
   ```

   The first time, download the two models (about 1.3 GB; the Ollama image itself is about 8.5 GB on disk):

   ```powershell
   docker compose exec ollama ollama pull qwen2.5:1.5b
   ```

   ```powershell
   docker compose exec ollama ollama pull nomic-embed-text
   ```

   On an 8 GB laptop, close other heavy apps (browser tabs, Notion, Steam, other databases) while the agents run:
   the local model needs about 2 GB and becomes very slow once Windows starts swapping (see docs/ARCHITECTURE.md,
   section 9). No local model? Put `LLM_PROVIDER=gemini` and a `GEMINI_API_KEY` in `.env` instead.
   `GET /api/v1/llm/status` tells you whether the model is ready. If it says Ollama is not reachable although the
   container is running (this can happen after Docker Desktop restarts), recreate the container; the models are kept:

   ```powershell
   docker compose up -d --force-recreate ollama
   ```

3. Start the backend on http://localhost:8080. Liquibase creates the schema on first start:

   ```powershell
   backend\mvnw -f backend\pom.xml spring-boot:run
   ```

   In IntelliJ, run `ResearchGraphApplication` with the working directory set to the repo root
   (the default when the repo root is opened as the project).

   Try the API in Swagger UI at http://localhost:8080/swagger-ui.html: call `POST /auth/register`,
   copy the `accessToken`, press "Authorize" and paste it.

   For a demo, start with the `demo` profile: agents pause 2 seconds per job so the live feed is easy to follow,
   and agents retire after 3 bad ratings and specialists spawn after 2 repeats:

   ```powershell
   backend\mvnw -f backend\pom.xml spring-boot:run "-Dspring-boot.run.profiles=demo"
   ```

   The live feed is STOMP over WebSocket at `ws://localhost:8080/ws` (send the access token as an
   `Authorization: Bearer ...` header in the CONNECT frame, then subscribe to
   `/topic/workspaces/{workspaceId}/actions`, `/agents`, `/map`, `/runs` or `/runs/{runId}/log`).

   To try the experiment loop, create a workspace and call
   `POST /api/v1/workspaces/{workspaceId}/samples/dropout-two-moons`. It adds the Dropout paper, the make_moons
   dataset and a question, and plans an experiment. Approve the waiting `RUN_EXPERIMENT` action
   (`GET /actions?status=WAITING_APPROVAL`, then `POST /actions/{id}/approve`) and the run takes a few seconds.
   `GET /experiments/{experimentId}` then shows the reproducibility card, and `POST .../what-if` with
   `{"params": {"dropout": 0.0}}` runs it again without dropout. See samples/dropout-two-moons/README.md.

4. Start the web app on http://localhost:5173 (a second terminal, backend still running). The dev server
   forwards `/api` and `/ws` to the backend on port 8080, so no extra setup is needed:

   ```powershell
   npm --prefix frontend install
   ```

   ```powershell
   npm --prefix frontend run dev
   ```

   Register, create a workspace, then "More" -> "Load Dropout sample". Approve the run under Approvals, open the
   experiment under Experiments to see the live log, the reproducibility card and the charts, and try the
   "What if..." bar. On a phone-sized screen the app switches to a list view with tabs at the bottom.

5. Run the tests: see [Testing](#testing).

To wipe the local database and start fresh: `docker compose down -v`.

## Run everything in Docker

`docker-compose.prod.yml` builds and starts the database, backend, runner and web app (served by nginx), with
Caddy in front as the only published service. Login and registration are limited per client address, and Gemini
calls are capped for the whole app (`researchgraph.rate-limit` in `application.yml`).
It reads `POSTGRES_PASSWORD`, `JWT_SECRET` and `GEMINI_API_KEY` from `.env`. There is
no local model in this setup; to try it without a Gemini key, set `PROD_LLM_PROVIDER=canned` (fixed answers).

```powershell
docker compose -f docker-compose.prod.yml up -d --build
```

Open `http://localhost` (set `WEB_PORT` in `.env` if port 80 is taken). On a server with a domain name pointing
to it and ports 80 and 443 open, set `SITE_ADDRESS` to that name to serve over HTTPS. Useful commands:

```powershell
docker compose -f docker-compose.prod.yml ps
```

```powershell
docker compose -f docker-compose.prod.yml logs -f backend
```

```powershell
docker compose -f docker-compose.prod.yml down
```

`down` keeps the data; add `-v` to delete it.

## Testing

Every push and pull request runs the backend, web app, runner and extension tests on GitHub Actions
(`.github/workflows/ci.yml`). Locally, Docker must be running.

Backend tests with the coverage report (`backend/target/site/jacoco/index.html`). They start their own throwaway
Postgres in Docker, and the build fails if coverage drops below the floor set in `pom.xml`:

```powershell
backend\mvnw -f backend\pom.xml verify
```

Web app: tests with coverage (`frontend/coverage/index.html`), type check and lint:

```powershell
npm --prefix frontend run test:coverage
```

```powershell
npm --prefix frontend run typecheck
```

```powershell
npm --prefix frontend run lint
```

Runner (the limit tests need Linux, so they run in the container):

```powershell
docker compose run --rm -e COVERAGE_FILE=/tmp/.coverage runner python -m pytest --cov=app
```

Chrome extension:

```powershell
node --test extension
```

End-to-end: one Playwright test clicks through the whole example journey in Chrome (register, add a paper and a
question, summarise, cluster, accept a suggested link, reproduce the Dropout result, a what-if run, export,
open a share link signed out). It starts its own backend on port 8081 with `LLM_PROVIDER=canned` (fixed answers
instead of a model, so it takes under a minute) and the web app on port 5174, or reuses them if they are already
running. Postgres and the runner must be up:

```powershell
docker compose up -d postgres runner
```

```powershell
npm --prefix frontend run e2e
```

It uses the installed Chrome. Without Chrome, run `npx --prefix frontend playwright install chromium` once and set
`$env:E2E_CHANNEL = "chromium"`. Traces and screenshots of a failed run are saved in the temp folder
(`%TEMP%\researchgraph-e2e`); open one with `npx --prefix frontend playwright show-trace <path to trace.zip>`.

## Extras

- **Export.** Workspace menu -> "Export...": Markdown or PDF (topics, nodes with their notes and links, a
  relationships table, experiments with their verdict and metrics) or JSON (everything, including the text read
  from each page). Viewers can export too.
- **Timeline.** The "Timeline" view replays how the map grew, event by event: play, pause, step, speed and a
  slider. The canvas is read-only there.
- **Share.** Workspace menu -> "Share..." (owners): add people by email as editor or viewer, and create read-only
  links that open at `/s/<token>` without an account (no expiry, 7 or 30 days). Revoke a link to close it.
- **Telegram.** Create a bot with @BotFather in Telegram (`/newbot`), put its token in `.env` as
  `TELEGRAM_BOT_TOKEN` and restart the backend. Then in a workspace menu choose "Telegram...", press
  "Link Telegram" and press Start in the chat that opens. When an agent waits for approval you get a message with
  Approve and Reject buttons. Commands: `/status`, `/approvals`, `/approve <id>`, `/reject <id>`, `/unlink`,
  `/help`. The bot uses long polling, so the laptop needs no public address.
- **Chrome extension.** Load `extension/` unpacked in `chrome://extensions` (Developer mode), sign in with your
  ResearchGraph account and send the open tabs of the window to a workspace. See
  [extension/README.md](extension/README.md). Its tests run with `node --test extension`.

## License

See [LICENSE](LICENSE).
