# ResearchGraph architecture

## 1. ResearchGraph at a glance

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

**How to read this diagram**

- **You** (pink): you work in the browser, send tabs with the Chrome extension, and can approve things from your phone.
- **Workspace App** (blue): the web page you see, with the map, the list of agents and the approval buttons.
- **Brain** (green): the server that decides which agent does what and stops risky steps until you say yes.
- **Hands** (yellow): the parts that do the heavy work, running experiment code and running the AI model on your own laptop.
- **Memory** (purple): the database that keeps your map, your results, every fix that worked and the history of every change.

Follow the numbers 1 to 6 to see the order things happen in.

### Colour key (same in every diagram in this repo)

| Colour | Meaning |
|---|---|
| Pink `#FDE2E4` | The user and things in their hands (browser, phone, extension) |
| Blue `#DCEBFA` | Frontend (React app) |
| Green `#E3F1DF` | Backend (Spring Boot, agents) |
| Yellow `#FFF1D6` | Runner and AI model (Python runner, Ollama, Gemini) |
| Purple `#ECE4F7` | Database (PostgreSQL + pgvector) |

---

## 2. Detailed system diagram

```mermaid
flowchart TB
    subgraph CLIENTS["Clients"]
        BR("Browser<br/>React app")
        EXT("Chrome extension<br/>send open tabs")
        TG("Telegram app<br/>on the phone")
    end

    subgraph WEB["frontend :3000"]
        NG("nginx<br/>serves the built React app")
    end

    subgraph API["backend :8080 (Spring Boot)"]
        REST("REST API<br/>/api/v1")
        WS("WebSocket STOMP<br/>/ws")
        ENG("Agent engine<br/>Controller + agents on virtual threads")
        BOT("Telegram client<br/>long polling")
    end

    subgraph WORK["Runner and AI"]
        RUN("runner :8000<br/>FastAPI, runs scripts with limits")
        OLL("ollama :11434<br/>local LLM + embeddings")
        GEM("Gemini API<br/>optional, cloud")
    end

    TAPI("Telegram Bot API<br/>api.telegram.org")
    DB("postgres :5432<br/>PostgreSQL 16 + pgvector")

    BR -->|"HTTP"| NG
    BR -->|"REST + JWT"| REST
    BR <-->|"WebSocket"| WS
    EXT -->|"REST + JWT<br/>POST /import"| REST
    TG <-->|"chat"| TAPI
    BOT <-->|"HTTPS getUpdates / sendMessage"| TAPI
    REST --> ENG
    ENG --> WS
    ENG -->|"HTTP JSON<br/>POST /runs"| RUN
    ENG -->|"Ollama API<br/>/api/generate, /api/embeddings"| OLL
    ENG -.->|"HTTPS, if enabled"| GEM
    REST -->|"JDBC"| DB
    ENG -->|"JDBC"| DB
    BOT --> ENG

    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    classDef frontend fill:#DCEBFA,stroke:#5B8DC9,stroke-width:1px,color:#1F2933
    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef runner fill:#FFF1D6,stroke:#D4A24C,stroke-width:1px,color:#1F2933
    classDef database fill:#ECE4F7,stroke:#8C6BB8,stroke-width:1px,color:#1F2933
    class BR,EXT,TG,TAPI user
    class NG frontend
    class REST,WS,ENG,BOT backend
    class RUN,OLL,GEM runner
    class DB database
```

Notes:

- In development the React app runs on Vite at `:5173` and calls the backend directly.
- The Telegram bot uses long polling (the backend asks Telegram for new messages), so the laptop needs no public port.
- Only the backend talks to the runner, Ollama and the database. The browser never reaches them directly.
- Ollama is the default LLM. Gemini is switched on with `LLM_PROVIDER=gemini` and a key in `.env`.

---

## 3. Backend module layout

Package root: `com.researchgraph`. Each module owns its controllers, services, repositories, entities and DTOs.

```text
com.researchgraph
├── ResearchGraphApplication.java
├── common        error handler (@RestControllerAdvice), error body, config, security config
├── auth          register, login, refresh, JWT filter, current user
├── workspace     workspaces, members and roles, share links
├── graph         nodes, edges, topics, tags, notes, bulk import
├── search        full text + trigram + vector search over the map
├── agent         Controller, agent registry, action queue, approvals, scoring, live feed
├── llm           LlmClient interface, OllamaClient, GeminiClient, prompt templates
├── experiment    experiments, runs, runner client, error classifier, fix playbook
├── memory        Fix Library, memory entries, next-best-experiment suggestions
├── export        Markdown, PDF and JSON export
├── timeline      map events, timeline replay
└── notify        Telegram bot, outgoing notifications
```

| Module | Owns | Talks to |
|---|---|---|
| auth | users, tokens | common |
| workspace | workspaces, workspace_members, share_links | auth |
| graph | nodes, edges, topics, tags, notes | workspace, timeline |
| search | read-only queries | graph |
| agent | agents, agent_actions | graph, llm, experiment, memory, notify |
| llm | no tables | Ollama, Gemini |
| experiment | experiments, experiment_runs | runner, memory, graph |
| memory | fixes, memory_entries | graph |
| export | no tables | graph, experiment |
| timeline | map_events | graph |
| notify | no tables | Telegram Bot API, agent |

Rule: modules call each other through service classes only, never through another module's repository.

---

## 4. Agent design

### 4.1 The agent team

```mermaid
flowchart LR
    READ("Reader<br/>fetches and summarises sources")
    SCOUT("Scout<br/>finds related papers and datasets")
    LIB("Librarian<br/>clusters nodes into topics")
    LINK("Linker<br/>suggests links with a reason")

    CTRL("Controller<br/>picks the best agent for each task")

    PLAN("Planner<br/>turns a question into an experiment plan")
    ENV("EnvSetup<br/>prepares packages and data")
    RUNA("Runner<br/>sends code to the runner service")
    DBG("Debugger<br/>classifies errors and finds fixes")
    CRIT("Critic<br/>compares results with the paper")

    SPEC("Specialists<br/>spawned for repeated task types")

    READ --- CTRL
    SCOUT --- CTRL
    LIB --- CTRL
    LINK --- CTRL
    CTRL --- PLAN
    CTRL --- ENV
    CTRL --- RUNA
    CTRL --- DBG
    CTRL --- CRIT
    CTRL -.- SPEC

    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef controller fill:#E3F1DF,stroke:#3F7A3C,stroke-width:3px,color:#1F2933
    class READ,SCOUT,LIB,LINK,PLAN,ENV,RUNA,DBG,CRIT,SPEC backend
    class CTRL controller
```

Left side: agents that help you understand. Right side: agents that run experiments.

### 4.2 Controller

The Controller is a backend service, not an LLM. For every task it:

1. Reads the task type (for example `SUMMARISE`, `CLUSTER`, `SUGGEST_LINKS`, `PLAN_EXPERIMENT`, `FIX_ERROR`).
2. Finds all active agents whose role can handle that type.
3. Picks the one with the highest score. Ties go to the agent with fewer running tasks.
4. Creates an `agent_action`. If the action is risky it goes to the approval queue first.
5. Runs the action on a virtual thread and pushes progress to the live feed.
6. Records the reward when the result is judged, then checks the retire, merge and spawn rules.

### 4.3 Agent roles

| Agent | Job | Uses | Needs approval |
|---|---|---|---|
| Reader | Fetch a page or PDF, extract text, write a summary node | HTTP fetch, LLM | No |
| Scout | Suggest related open papers and datasets | arXiv / Semantic Scholar APIs, LLM | Adding nodes: no (they come in as suggestions) |
| Librarian | Embed nodes and group them into topics | Ollama embeddings, pgvector | No (topics can be edited) |
| Linker | Suggest edges such as source -> topic or question -> answer, with a reason | pgvector, LLM | Suggestions only, you accept or reject |
| Planner | Turn a paper, question or "what if" into a runnable plan and script | LLM, Fix Library | Yes, the plan |
| EnvSetup | Work out packages, data files and config for the plan | pip allowlist, Fix Library | Yes, if it installs something new |
| Runner | Send the script to the runner service and collect logs and metrics | runner HTTP | Yes (covered by plan approval) |
| Debugger | Classify an error, apply a known fix or write a new one | error classifier, Fix Library, LLM | Yes for new fixes, no for known fixes when the workspace allows auto-fix |
| Critic | Compare obtained metrics with the paper and explain the gap | LLM | No |
| Specialists | Copy of a base role tuned for one task type, e.g. "Sklearn Debugger" | same as base role | Same as base role |

### 4.4 Agent lifecycle

An agent is always in one of four states: `IDLE`, `RUNNING`, `PAUSED`, `RETIRED`.
While it runs an action, that action can be `WAITING_APPROVAL`, and every action ends as `DONE` or `FAILED`.
Section 5 shows the full diagram.

### 4.5 Action approval queue

- Risky actions are saved in `agent_actions` with status `WAITING_APPROVAL` before anything happens.
  Risky means: running a script, installing a package, applying a new fix, deleting or merging nodes.
- The queue is shown in the Approvals panel and sent to Telegram (`/approve 42`, `/reject 42`).
- You can approve, reject, or redirect (edit the plan and send it back to the agent).
- Approved actions run. Rejected actions are closed with reward 0.0.
- A workspace setting `autoApplyKnownFixes` lets fixes that already worked before skip the queue.
- Every decision is stored with who made it and when.

### 4.6 Reward scoring

Each finished action gets a reward between 0 and 1:

| Outcome | Reward |
|---|---|
| Suggestion accepted / run succeeded | 1.0 |
| Suggestion edited before accepting | 0.6 |
| Run failed | 0.2 |
| Suggestion or action rejected | 0.0 |

The agent score is an exponential moving average, so recent results count more:

```text
score_new = 0.8 * score_old + 0.2 * reward        (new agents start at 0.5)
```

Scores are kept per agent and per task type, so an agent can be strong at summaries and weak at links.

### 4.7 Retire, merge and spawn rules

- **Retire:** an agent with score below 0.35 after at least 10 rated actions is set to `RETIRED`.
  It stops getting tasks but its history stays.
- **Merge:** if a retiring agent has an active agent with the same role, it is merged into that agent
  instead (action history moves over, the stronger agent keeps its score).
- **Spawn:** when the same task type shows up 5 or more times in a workspace, the Controller creates a specialist
  copy of the base role for it (for example "Sklearn Debugger"), starting at the base agent's score.
- The user can retire, pause or restore any agent by hand. That is also recorded.

---

## 5. Agent lifecycle diagram

```mermaid
flowchart TB
    START(("start"))
    IDLE("IDLE<br/>waiting for a task")
    RUNNING("RUNNING<br/>working on an action")
    WAIT("WAITING_APPROVAL<br/>risky step held for you")
    DONE("DONE<br/>action finished")
    FAILED("FAILED<br/>error or timeout")
    PAUSED("PAUSED<br/>stopped by you")
    RETIRED("RETIRED<br/>no more tasks")

    START -->|"agent created or spawned"| IDLE
    IDLE -->|"Controller assigns a task"| RUNNING
    RUNNING -->|"next step is risky"| WAIT
    WAIT -->|"you approve"| RUNNING
    WAIT -->|"you reject, reward 0.0"| DONE
    RUNNING -->|"result ready"| DONE
    RUNNING -->|"error after 3 tries or timeout"| FAILED
    DONE -->|"reward saved"| IDLE
    FAILED -->|"reward saved"| IDLE
    RUNNING -->|"you press pause"| PAUSED
    WAIT -->|"you press pause"| PAUSED
    PAUSED -->|"you resume or redirect"| RUNNING
    IDLE -->|"score below 0.35, merged,<br/>or retired by you"| RETIRED

    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    class START,IDLE,RUNNING,DONE,FAILED,RETIRED backend
    class WAIT,PAUSED user
```

Pink states are the ones where the next move is yours.

---

## 6. REST API

Base path `/api/v1`. All endpoints except auth and public share links need `Authorization: Bearer <JWT>`.
Errors always use one JSON body: `{ "timestamp", "status", "error", "message", "path", "details" }`.

| Method | Path | Purpose |
|---|---|---|
| POST | /auth/register | Create an account |
| POST | /auth/login | Get access and refresh tokens |
| POST | /auth/refresh | Swap a refresh token for a new pair (the old one stops working) |
| GET | /auth/me | Current user |
| GET | /workspaces | List my workspaces |
| POST | /workspaces | Create a workspace |
| GET | /workspaces/{wid} | Workspace details and settings |
| PATCH | /workspaces/{wid} | Rename or change settings |
| DELETE | /workspaces/{wid} | Delete a workspace (owner only) |
| GET | /workspaces/{wid}/members | List members and roles |
| POST | /workspaces/{wid}/members | Invite a member (OWNER, EDITOR, VIEWER) |
| PATCH | /workspaces/{wid}/members/{uid} | Change a member's role |
| DELETE | /workspaces/{wid}/members/{uid} | Remove a member |
| GET | /workspaces/{wid}/share-links | List share links (owner only) |
| POST | /workspaces/{wid}/share-links | Create a read-only share link |
| DELETE | /workspaces/{wid}/share-links/{lid} | Revoke a share link |
| GET | /shared/{token} | Public read-only view: workspace plus map (nodes without content, accepted links, topics) |
| GET | /workspaces/{wid}/nodes | List nodes (filter by type, tagId, topicId); no content field |
| POST | /workspaces/{wid}/nodes | Add a node (page, paper, dataset, code, note, question, result) |
| GET | /workspaces/{wid}/nodes/{nid} | Node with content, metadata, notes and tags |
| PATCH | /workspaces/{wid}/nodes/{nid} | Change only the fields sent: title, url, summary, content, metadata, position, importance, topicId / clearTopic |
| DELETE | /workspaces/{wid}/nodes/{nid} | Delete a node (its links, notes and tag links go with it) |
| POST | /workspaces/{wid}/import | Bulk add up to 200 `{url, title, type?, summary?}` items (Chrome extension); known URLs are skipped |
| GET | /workspaces/{wid}/edges | List edges (filter by status) |
| POST | /workspaces/{wid}/edges | Add an edge by hand (ACCEPTED right away) |
| PATCH | /workspaces/{wid}/edges/{eid} | Edit type, label or reason (edits to a suggestion are recorded) |
| POST | /workspaces/{wid}/edges/{eid}/accept | Accept a suggested link |
| POST | /workspaces/{wid}/edges/{eid}/reject | Reject a suggested link |
| DELETE | /workspaces/{wid}/edges/{eid} | Delete an edge |
| GET | /workspaces/{wid}/topics | List topic groups |
| POST | /workspaces/{wid}/topics | Create a topic |
| PATCH | /workspaces/{wid}/topics/{tid} | Rename or recolour (nodes move in and out through the node PATCH) |
| DELETE | /workspaces/{wid}/topics/{tid} | Delete a topic (nodes stay) |
| GET | /workspaces/{wid}/tags | List tags |
| POST | /workspaces/{wid}/tags | Create a tag (name unique per workspace) |
| DELETE | /workspaces/{wid}/tags/{tagId} | Delete a tag and remove it from all nodes |
| PUT | /workspaces/{wid}/nodes/{nid}/tags | Replace the tags on a node with `{tagIds}` |
| GET | /workspaces/{wid}/nodes/{nid}/notes | List notes and highlights on a node |
| POST | /workspaces/{wid}/nodes/{nid}/notes | Add a note, highlight or comment |
| PATCH | /workspaces/{wid}/notes/{noteId} | Edit a note |
| DELETE | /workspaces/{wid}/notes/{noteId} | Delete a note |
| GET | /workspaces/{wid}/search?q=&limit= | Search nodes (full text + typos), notes, tags and topics; note hits carry nodeId |
| GET | /workspaces/{wid}/agents | List agents with state and score |
| POST | /workspaces/{wid}/agents/{aid}/pause | Pause an agent |
| POST | /workspaces/{wid}/agents/{aid}/resume | Resume an agent |
| POST | /workspaces/{wid}/agents/{aid}/retire | Retire an agent by hand |
| POST | /workspaces/{wid}/tasks | Ask the Controller to do something (summarise, cluster, plan...) |
| GET | /workspaces/{wid}/actions | Action log (filter by status, e.g. WAITING_APPROVAL) |
| POST | /workspaces/{wid}/actions/{actId}/approve | Approve a held action |
| POST | /workspaces/{wid}/actions/{actId}/reject | Reject a held action |
| POST | /workspaces/{wid}/actions/{actId}/redirect | Edit the plan and send it back |
| GET | /workspaces/{wid}/experiments | List experiments |
| POST | /workspaces/{wid}/experiments | Create an experiment from a paper, question or idea |
| GET | /workspaces/{wid}/experiments/{xid} | Experiment with runs and reproducibility card |
| POST | /workspaces/{wid}/experiments/{xid}/runs | Start a run |
| POST | /workspaces/{wid}/experiments/{xid}/what-if | Re-run with changed parameters |
| GET | /workspaces/{wid}/runs/{rid} | Run status, logs, metrics, fixes used |
| GET | /workspaces/{wid}/experiments/{xid}/suggestions | Next-best-experiment suggestions |
| GET | /fixes | Fix Library (shared across my workspaces) |
| GET | /fixes/{fid} | One fix with where it was used |
| GET | /workspaces/{wid}/memory | Memory entries (successes, failures, fixes) |
| GET | /workspaces/{wid}/timeline | Map events for replay (from, to) |
| GET | /workspaces/{wid}/export?format= | Export links, notes and relationships (md, pdf or json) |
| POST | /notify/telegram/link | Link a Telegram chat to my account with a one-time code |

Map ids are always checked against the workspace in the path: an id from another workspace gets 404, like a missing one.

### Map events

Every map write stores one row in `map_events` in the same transaction as the change, with the acting user,
the entity id and a small payload of what changed. Reads and failed writes store nothing. The timeline replays
these rows, and the live map feed (phase 5) will publish them.

| Entity | Event types |
|---|---|
| Node | `NODE_CREATED` (payload `source: import` for imports), `NODE_UPDATED`, `NODE_DELETED`, `NODE_TAGS_SET` |
| Edge | `EDGE_CREATED`, `EDGE_UPDATED` (`whileSuggested: true` when a suggestion was edited), `EDGE_ACCEPTED`, `EDGE_REJECTED`, `EDGE_DELETED` |
| Topic | `TOPIC_CREATED`, `TOPIC_UPDATED`, `TOPIC_DELETED` |
| Tag | `TAG_CREATED`, `TAG_DELETED` |
| Note | `NOTE_CREATED`, `NOTE_UPDATED`, `NOTE_DELETED` (note text is not copied into events) |

### WebSocket topics (STOMP over `/ws`)

The client connects with the JWT in the STOMP `CONNECT` header. The backend checks workspace membership on every subscribe.

| Topic | What arrives |
|---|---|
| /topic/workspaces/{wid}/agents | Agent state changes and score updates |
| /topic/workspaces/{wid}/actions | New, approved, rejected and finished actions (the live agent feed) |
| /topic/workspaces/{wid}/map | Node, edge and topic changes, so every open tab stays in sync |
| /topic/runs/{rid}/log | Live stdout and stderr lines of a running experiment |
| /user/queue/notifications | Personal messages, e.g. "an action needs your approval" |

---

## 7. Data model overview

Keys and relations only. Full columns come in phase 2.

```mermaid
erDiagram
    USERS ||--o{ WORKSPACE_MEMBERS : "is member"
    USERS ||--o{ REFRESH_TOKENS : "logs in with"
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : "has"
    WORKSPACES ||--o{ SHARE_LINKS : "shared by"
    WORKSPACES ||--o{ TOPICS : "groups"
    WORKSPACES ||--o{ NODES : "contains"
    TOPICS |o--o{ NODES : "clusters"
    NODES ||--o{ EDGES : "source of"
    NODES ||--o{ EDGES : "target of"
    WORKSPACES ||--o{ TAGS : "defines"
    NODES ||--o{ NODE_TAGS : "tagged"
    TAGS ||--o{ NODE_TAGS : "used in"
    NODES ||--o{ NOTES : "has"
    WORKSPACES ||--o{ AGENTS : "runs"
    AGENTS ||--o{ AGENT_ACTIONS : "performs"
    AGENTS |o--o{ EDGES : "suggests"
    WORKSPACES ||--o{ EXPERIMENTS : "holds"
    NODES |o--o{ EXPERIMENTS : "based on"
    EXPERIMENTS ||--o{ EXPERIMENT_RUNS : "has"
    EXPERIMENT_RUNS |o--o{ FIXES : "first found"
    EXPERIMENT_RUNS ||--o{ MEMORY_ENTRIES : "recorded as"
    FIXES |o--o{ MEMORY_ENTRIES : "applied in"
    WORKSPACES ||--o{ MAP_EVENTS : "logs"

    USERS {
        uuid id PK
        string email
    }
    WORKSPACES {
        uuid id PK
        uuid owner_id FK
    }
    WORKSPACE_MEMBERS {
        uuid workspace_id FK
        uuid user_id FK
        string role
    }
    SHARE_LINKS {
        uuid id PK
        uuid workspace_id FK
        string token
    }
    TOPICS {
        uuid id PK
        uuid workspace_id FK
    }
    NODES {
        uuid id PK
        uuid workspace_id FK
        uuid topic_id FK
        string type
        vector embedding
    }
    EDGES {
        uuid id PK
        uuid source_id FK
        uuid target_id FK
        string status
        uuid created_by_agent FK
    }
    TAGS {
        uuid id PK
        uuid workspace_id FK
    }
    NODE_TAGS {
        uuid node_id FK
        uuid tag_id FK
    }
    NOTES {
        uuid id PK
        uuid node_id FK
    }
    AGENTS {
        uuid id PK
        uuid workspace_id FK
        string role
        string state
        float score
    }
    AGENT_ACTIONS {
        uuid id PK
        uuid agent_id FK
        string status
        float reward
    }
    EXPERIMENTS {
        uuid id PK
        uuid workspace_id FK
        uuid source_node_id FK
    }
    EXPERIMENT_RUNS {
        uuid id PK
        uuid experiment_id FK
        string status
    }
    FIXES {
        uuid id PK
        string error_class
        string error_signature
    }
    MEMORY_ENTRIES {
        uuid id PK
        uuid run_id FK
        uuid fix_id FK
        string outcome
    }
    MAP_EVENTS {
        bigint id PK
        uuid workspace_id FK
        string event_type
    }
    REFRESH_TOKENS {
        uuid id PK
        uuid user_id FK
        string token_hash
    }
```

The Fix Library (`fixes`) is not tied to one workspace, so a fix found in one project helps the next one.

---

## 8. Repository layout and services

```text
ResearchGraph/
├── backend/              Spring Boot 3, Java 21, Maven wrapper
│   ├── src/main/java/com/researchgraph/...
│   ├── src/main/resources/db/migration/   Flyway SQL
│   ├── src/test/java/...
│   └── Dockerfile
├── frontend/             React 18 + Vite + TypeScript
│   ├── src/
│   ├── nginx.conf
│   └── Dockerfile
├── runner/               Python 3.11 FastAPI experiment runner
│   ├── app/
│   ├── tests/
│   └── Dockerfile
├── extension/            Chrome extension (send open tabs)
├── samples/              Demo data, e.g. Dropout on two-moons
├── docs/                 ARCHITECTURE.md, WORKFLOW.md
├── docker-compose.yml
├── .env.example
└── README.md
```

| Compose service | Image / build | Port | Notes |
|---|---|---|---|
| postgres | pgvector/pgvector:pg16 | 5432 | Volume `pgdata` |
| backend | ./backend | 8080 | Depends on postgres, runner, ollama |
| frontend | ./frontend (nginx) | 3000 | Static build; 5173 when running Vite in dev |
| runner | ./runner | 8000 | Only reachable inside the compose network |
| ollama | ollama/ollama | 11434 | Volume `ollama` for downloaded models |

---

## 9. Non-functional requirements

### Runs on an 8 GB laptop CPU

| Part | Memory budget |
|---|---|
| Ollama with a small quantised model (e.g. `qwen2.5:1.5b` or `llama3.2:3b`) + `nomic-embed-text` | about 2.5 GB |
| backend (JVM `-Xmx512m`) | about 700 MB |
| postgres | about 300 MB |
| runner (one run at a time, capped) | up to 1 GB |
| frontend (nginx) | under 50 MB |

That leaves room for the OS and a browser. Demo experiments use small public datasets and scikit-learn / NumPy on CPU.
No GPU-only packages. Agent work runs on virtual threads, so waiting on the LLM does not block other requests.
Gemini can be switched on if the laptop is too slow.

### Security

- Passwords hashed with BCrypt. Short-lived access JWT (15 min, HS256, signed with `JWT_SECRET`) and refresh token
  (7 days). Refresh tokens are random, stored only as SHA-256 hashes, and single use: every refresh revokes the
  old one and returns a new pair.
- Workspace roles: OWNER (everything), EDITOR (edit map, run agents, approve), VIEWER (read only).
  Checked with method-level security on every service call, and on every WebSocket subscribe.
- Share links are random tokens, read-only, revocable, with optional expiry.
- Secrets only in `.env`, never in the repo.
- Runner sandbox: runs as a non-root user in its own container, per-run timeout (default 120 s),
  memory and CPU limits, pip installs only from an allowlist, a fresh temp folder per run that is deleted afterwards,
  and no network access except the package index. The runner port is not published outside Docker.
- Risky agent actions always pass through the approval queue unless the workspace owner allows auto-apply for known fixes.

### Testing strategy

| Level | Tools | What |
|---|---|---|
| Unit | JUnit 5, Mockito | Services, Controller choice, reward maths, error classifier |
| Repository | Testcontainers (pgvector image) | Migrations, queries, vector and text search |
| Web | MockMvc, Spring Security test | Every endpoint, auth and role checks, error body |
| LLM | Fake `LlmClient` | Agent logic without a real model |
| Runner | pytest | Timeouts, limits, allowlist |
| Frontend | Vitest, React Testing Library | Stores, hooks, key components |
| End to end | Playwright | The full example journey from paper to export |
