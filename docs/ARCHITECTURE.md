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
| notify | telegram_links | Telegram Bot API, agent (action events, approvals), workspace |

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

The Controller (`agent/ControllerAgent.java`) is a backend service, not an LLM. For every task it:

1. Reads the task type (table below) and checks its input (nodes must be in the workspace).
2. Finds the agents that can take it: right role, not PAUSED or RETIRED, and specialists only for their own task type.
3. Picks the one with the highest score **for that task type**. Ties go to the agent with fewer open actions, then
   the oldest. With a small chance (`explore-rate`) it picks a random capable agent instead, so a weaker agent
   still gets rated. The caller can also name the agent (`agentId`).
4. Creates an `agent_action`. If the task type is risky it waits in the approval queue first. Workers can
   chain follow-up tasks (Planner -> EnvSetup -> Runner -> Debugger / Critic) through the same path.
5. Runs the action on a virtual thread (`AgentRunner`) and pushes every state change to the live feed.
6. Records the reward when the result is judged, then checks the retire, merge and spawn rules.

| Task type | Agent | Needs approval |
|---|---|---|
| `SUMMARISE` (needs nodeIds) | Reader | No |
| `FIND_SOURCES` | Scout | No |
| `CLUSTER` | Librarian | No |
| `SUGGEST_LINKS` | Linker (two strategies: `embedding`, `keyword`) | No, each link is accepted or rejected later |
| `PLAN_EXPERIMENT` (needs `experimentId`) | Planner | No, it only writes the plan |
| `SETUP_ENV` (needs `experimentId`) | EnvSetup | No, it only checks packages |
| `RUN_EXPERIMENT` (needs `runId`) | Runner | Yes for the first run of a plan; retries and what-if runs of an approved script are queued directly |
| `FIX_ERROR` (needs `runId`) | Debugger | Yes, except a known fix when the workspace has `autoApplyKnownFixes` |
| `COMPARE_RESULTS` (needs `experimentId`, or `reported` + `obtained` in the payload) | Critic | No |

The four map tasks (`SUMMARISE`, `FIND_SOURCES`, `CLUSTER`, `SUGGEST_LINKS`) run one at a time per node: while
one is queued or running, the same task type for any of its nodes gets 409 (no nodeIds means the whole map, which
overlaps everything). A per-workspace advisory lock makes two requests sent at the same moment queue up for this
check. The node drawer disables its Summarise button while that node is being summarised.

Every agent is a database row (who, scores, state) plus a worker bean per role and strategy (how the job is done,
interface `AgentWorker`). The Reader, Librarian, embedding Linker and Critic use the language model (section 4.8),
the keyword Linker uses plain keyword / citation matching on purpose, and since phase 7 Planner, EnvSetup, Runner
and Debugger are real (section 4.9). Only the Scout is still simulated: it reports what it would do, and
`"simulateFailure": true` in the task payload makes it fail.

A new workspace gets its team on creation: Reader, Scout, Librarian, Linker (embeddings), Linker (keywords),
Planner, EnvSetup, Runner, Debugger, Critic. On server start, actions left RUNNING are marked FAILED
(`interrupted`, no reward) and QUEUED actions are started again.

### 4.3 Agent roles

| Agent | Job | Uses | Needs approval |
|---|---|---|---|
| Reader | Fetch a page or PDF, extract text, write a summary node | HTTP fetch, LLM | No |
| Scout | Suggest related open papers and datasets | arXiv / Semantic Scholar APIs, LLM | Adding nodes: no (they come in as suggestions) |
| Librarian | Embed nodes and group them into topics | Ollama embeddings, pgvector | No (topics can be edited) |
| Linker | Suggest edges such as source -> topic or question -> answer, with a reason | pgvector, LLM | Suggestions only, you accept or reject |
| Planner | Pick a script template (or use the user's script), map the question to its parameters, write the plan | script templates, LLM | No, the first run is what gets approved |
| EnvSetup | Work out packages from the script's imports and check them against the runner allowlist | runner `/packages` | No |
| Runner | Send the script to the runner service, stream logs, save metrics and environment | runner HTTP | Yes for the first run of a plan |
| Debugger | Classify an error, apply a known fix or write a new one | error classifier, Fix Library, LLM | Yes for new fixes, no for known fixes when the workspace allows auto-fix |
| Critic | Compare obtained metrics with the paper and explain the gap | LLM | No |
| Specialists | Copy of a base role tuned for one task type, e.g. "Sklearn Debugger" | same as base role | Same as base role |

### 4.4 Agent lifecycle

An agent is always in one of four states: `IDLE`, `RUNNING`, `PAUSED`, `RETIRED`.
While it runs an action, that action can be `WAITING_APPROVAL`, and every action ends as `DONE` or `FAILED`.
Section 5 shows the full diagram.

### 4.5 Action approval queue

- Risky actions are saved in `agent_actions` with status `WAITING_APPROVAL` before anything happens.
  Risky means: the first run of a plan, applying a new fix, a fix that changes the script text, deleting or
  merging nodes. Its payload shows the script, parameters and packages, so approving it is approving the plan.
- Retries and what-if runs that only change parameters inside the template's schema are queued without a new
  approval. Their payload stores `approvedVia` (the approved action), so every run traces back to a person.
- Rejecting a waiting run cancels its queued run row.
- The queue is shown in the Approvals panel and sent to the linked Telegram chats of owners and editors, with
  Approve and Reject buttons. `/approve 1a2b3c4d` and `/reject 1a2b3c4d` take the first characters of the id.
  The bot acts as the linked user, so the same role checks apply (a viewer is refused).
- You can approve, reject, or redirect (add instructions and change the payload; it stays in the queue and is
  marked `redirected`).
- Approved actions run. Rejected actions are closed with reward 0.0. Approving or rejecting anything that is not
  waiting gives 409.
- Pausing an agent keeps its queued work waiting; resuming starts it.
- A workspace setting `autoApplyKnownFixes` lets fixes that already worked before skip the queue. Only the
  workspace owner can change settings.
- Every decision (approve, reject, redirect) is stored with who made it and when.

### 4.6 Reward scoring

Each finished action gets a reward between 0 and 1:

| Outcome | Reward |
|---|---|
| Suggested link accepted / action succeeded | 1.0 |
| Suggested link edited before accepting / action redirected before approval, then succeeded | 0.6 |
| Action failed | 0.2 |
| Suggested link or action rejected | 0.0 |

Linkers are rated per suggestion when you decide on it, not when their job finishes. Actions that were cut off by a
server restart get no reward.

The score is an exponential moving average, so recent results count more:

```text
score_new = 0.8 * score_old + 0.2 * reward        (every task-type score starts at 0.5)
```

Scores are kept **per agent and per task type** in `agent_task_scores` (`score`, `rated_count`), so an agent can be
strong at one task and weak at another. `agents.score` on the agent card is the average of its task-type scores and
`agents.rated_actions` the total. Example: 0.5, then a rejection (0.4), then a success (0.52), then a success (0.616).

### 4.7 Retire, merge and spawn rules

All three use the task-type score and count. Thresholds come from config (`researchgraph.agents.*`).

| Setting | Default | `demo` profile |
|---|---|---|
| `retire-below` | 0.35 | 0.35 |
| `min-rated-actions` | 10 | 3 |
| `spawn-after` | 5 | 2 |
| `explore-rate` | 0.1 | 0.3 |
| `simulated-delay` (pause per job, to follow the live feed) | 0s | 2s |

- **When is an agent weak?** Its score for a task type is below `retire-below` after at least `min-rated-actions`
  rated actions of that type.
- **Merge:** a weak agent with another active agent of the same role **and strategy** (for example a specialist and
  its base) is merged into the strongest of them: it is retired, `merged_into` is set and its action history moves over.
- **Retire:** otherwise, if another active agent can do the task (for example the other Linker strategy), the weak
  agent is retired. Its history stays.
- **Keep:** if it is the last agent that can do the task, it stays, so a task type is never left with nobody.
- **Spawn:** once a task type has been requested `spawn-after` times in a workspace and no active specialist exists
  for it, the Controller copies the current best agent for that type as a specialist (same role and strategy,
  starting at that agent's score for the type).
- You can pause, resume, retire and restore any agent by hand.

Run the backend with `--spring.profiles.active=demo` to see retire and spawn within a few clicks.

### 4.8 Language model layer

All model access goes through one interface, `llm/LlmClient` (`generate`, `embed`, `status`). `LLM_PROVIDER` picks the
implementation:

| Provider | Chat model | Embedding model | Notes |
|---|---|---|---|
| `ollama` (default) | `qwen2.5:1.5b` | `nomic-embed-text` (768 numbers) | Local, CPU only, in Docker. `OLLAMA_CHAT_MODEL` / `OLLAMA_EMBED_MODEL` to change |
| `gemini` | `gemini-3.5-flash-lite` | `gemini-embedding-001` asked for 768 numbers | Cloud, needs `GEMINI_API_KEY`; the key goes in a header, never in a URL |

- **What each agent asks the model**

  | Agent | What it does with the model |
  |---|---|
  | Reader | If the node has no text, it reads the link first (web page or PDF). Page text keeps one line per paragraph, and reference lists that publishers mark up are dropped. When there is an abstract (the page's `citation_abstract` or description meta tag or abstract block, kept in the node's `metadata.abstract`, or an "Abstract" heading in the text), only the abstract is summarised, in one call. Otherwise the references and acknowledgements are cut off and long text is split into chunks of about 6000 characters (at most 6); each chunk gets 2-3 sentences of notes, and the notes are merged with the first one weighted most. The summary is 3-5 sentences: what kind of work it is (study, review, primer, dataset, tool), what it is about, and its findings, or for a review what it covers. An existing summary is kept unless the task says `"overwrite": true`. |
  | Librarian | Embeds nodes without a current embedding, groups them by average-linkage clustering on cosine similarity (`cluster-similarity`), and names each group of 2+ with the model (2-4 words). Nodes you put in a topic yourself are left alone unless `"reassign": true`. |
  | Embedding Linker | Pairs with embedding similarity of at least `link-similarity`, plus one sentence from the model explaining each link (`llm-link-reasons`). |
  | Keyword Linker | No model at all, so the scores compare an LLM strategy with a plain one. |
  | Critic | The verdict (REPRODUCED / PARTLY_REPRODUCED / NOT_REPRODUCED, tolerance 5 % relative) is plain maths; the model only writes a 3-4 sentence explanation and is told not to invent numbers. |

- **Embeddings** are stored with the model that made them (`nodes.embedding_model`). Switching provider re-embeds
  nodes instead of comparing vectors from two different models. Editing a node's text clears its embedding.
- **Prompt safety**: text from pages, PDFs and notes is wrapped in `<document>` tags and the system prompt says it is
  data, not instructions. Agents still only suggest; risky steps need approval.
- **Model down** (not running, timeout, missing model, bad key, quota): the action is FAILED with
  `infrastructure: true` and gets **no reward**, so an agent is never rated down for an outage.
  `GET /api/v1/llm/status` shows the provider, whether it is reachable and which models still need `ollama pull`;
  the backend logs the same on startup and starts anyway.
- **No database connection is held during model calls**: workers read, call the model, then write in one short
  transaction (`AgentTx`), re-reading the node so edits made meanwhile are not overwritten.
- **Reading links safely** (`fetch/SafeFetcher`): only http and https, the host must resolve to a public address
  (no localhost, private ranges, link-local such as 169.254.169.254, carrier-grade NAT, multicast), every redirect is
  checked again (at most 3), 15 s timeout, 10 MB cap. HTML is reduced to the article text (jsoup), PDFs to their text
  (PDFBox).

---

### 4.9 Experiment loop

1. `POST /experiments` saves the experiment and submits `PLAN_EXPERIMENT`.
2. Planner picks a template (first one: `dropout_two_moons`) or takes the script given, asks the model to map the
   question to template parameters (checked against the parameter schema, defaults if the model is down or answers
   nonsense), and submits `SETUP_ENV`.
3. EnvSetup turns imports into packages (`sklearn` -> `scikit-learn`), checks the runner allowlist, creates run 1
   (QUEUED) and submits `RUN_EXPERIMENT`, which waits for approval.
4. Runner streams the script through the runner service. Success: metrics, environment and log saved, a RESULT
   node linked to the source node with an accepted `PRODUCED` edge, a SUCCESS memory entry, and `COMPARE_RESULTS`
   for the Critic. Failure: the error classifier stores the error class and a normalised signature, a FAILURE
   memory entry is written, and `FIX_ERROR` is submitted while the attempt is below 3.
5. Debugger looks for a known fix in the Fix Library (same error class and signature), then the playbook, then
   asks the model (only parameter changes inside the schema, or a text replace that needs approval). The fix is
   applied to a new run (attempt + 1, parent run, `fix_id`) and the retry is submitted. When the retry succeeds the
   fix's success count goes up and a FIX memory entry is written. After 3 attempts the run stays FAILED.

The reproducibility card on `GET /experiments/{xid}` shows the latest run's metrics next to the reported ones,
the Critic's explanation, parameters, seed, packages and versions, runtime and the chain of fixes. Suggestions are
plain rules over the parameter schema (more seeds, a nearby untried value, longer or shorter training when the
train / test gap is large), at most five.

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
| PATCH | /workspaces/{wid} | Rename (editor) or change settings (owner only) |
| DELETE | /workspaces/{wid} | Delete a workspace (owner only) |
| GET | /workspaces/{wid}/members | List members and roles |
| POST | /workspaces/{wid}/members | Invite a member (OWNER, EDITOR, VIEWER) |
| PATCH | /workspaces/{wid}/members/{uid} | Change a member's role |
| DELETE | /workspaces/{wid}/members/{uid} | Remove a member |
| GET | /workspaces/{wid}/share-links | List share links (owner only) |
| POST | /workspaces/{wid}/share-links | Create a read-only share link |
| DELETE | /workspaces/{wid}/share-links/{lid} | Revoke a share link |
| GET | /shared/{token} | Public read-only view: workspace plus map (nodes without content, accepted links, topics) |
| GET | /workspaces/{wid}/map | Whole map in one call for the web app: nodes (no content), topics, and all links except rejected ones |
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
| GET | /workspaces/{wid}/agents | The team: state, overall score, scores per task type, open actions |
| POST | /workspaces/{wid}/agents/{aid}/pause | Pause an agent (its queued work waits) |
| POST | /workspaces/{wid}/agents/{aid}/resume | Resume an agent and start its queued work |
| POST | /workspaces/{wid}/agents/{aid}/retire | Retire an agent by hand |
| POST | /workspaces/{wid}/agents/{aid}/restore | Bring a retired agent back |
| POST | /workspaces/{wid}/tasks | Give the Controller a task `{taskType, nodeIds?, payload?, agentId?}`; 202 with the action |
| GET | /workspaces/{wid}/actions?status=&limit= | Action log, newest first (status=WAITING_APPROVAL is the approval queue) |
| GET | /workspaces/{wid}/actions/{actId} | One action with its result and reward |
| POST | /workspaces/{wid}/actions/{actId}/approve | Approve a waiting action; it runs |
| POST | /workspaces/{wid}/actions/{actId}/reject | Reject a waiting action (reward 0.0) |
| POST | /workspaces/{wid}/actions/{actId}/redirect | `{instructions, payload?}`: change the plan; it keeps waiting |
| GET | /llm/status | Which model provider is set up and whether it answers |
| GET | /experiment-templates | Built-in script templates with their parameter schema |
| GET | /workspaces/{wid}/experiments | List experiments |
| POST | /workspaces/{wid}/experiments | `{title, question?, sourceNodeId?, template? or script?, params?, reportedMetrics?}`; plans it |
| GET | /workspaces/{wid}/experiments/{xid} | Experiment with runs and reproducibility card |
| POST | /workspaces/{wid}/experiments/{xid}/runs | Start a new run of the approved plan |
| POST | /workspaces/{wid}/experiments/{xid}/what-if | `{params}`: re-run with changed parameters (400 outside the schema) |
| GET | /workspaces/{wid}/runs/{rid} | Run status, log, metrics, environment, fix used |
| GET | /workspaces/{wid}/experiments/{xid}/suggestions | Next-best-experiment suggestions |
| POST | /workspaces/{wid}/samples/dropout-two-moons | Seed the Dropout two-moons sample (nodes and experiment) |
| GET | /fixes?errorClass= | Fix Library (shared across users) |
| GET | /fixes/{fid} | One fix with where it was used in my workspaces |
| GET | /workspaces/{wid}/memory?outcome=&limit= | Memory entries (successes, failures, fixes) |
| GET | /workspaces/{wid}/timeline?afterId=&limit=&from=&to= | Map events in order for replay, with actor names; pages of up to 2000 (`nextAfterId`) |
| GET | /workspaces/{wid}/export?format=md\|pdf\|json | Download the workspace (viewers allowed). md and pdf: topics, nodes with notes and links, relationships, experiments. json: everything, node content included |
| GET | /notify/telegram | Is the bot set up on this server, its username, is my chat linked |
| POST | /notify/telegram/link | One-time code and `t.me/<bot>?start=<code>` link (10 minutes) that links a chat to my account |
| DELETE | /notify/telegram | Unlink my Telegram chat |

Map ids are always checked against the workspace in the path: an id from another workspace gets 404, like a missing one.

### Map events

Every map write stores one row in `map_events` in the same transaction as the change, with the acting user or
agent (`actor_user_id` / `actor_agent_id`), the entity id and a small payload of what changed. Reads and failed
writes store nothing. The timeline replays these rows, and the live map feed publishes each one after commit.

| Entity | Event types |
|---|---|
| Node | `NODE_CREATED` (payload `source: import` for imports), `NODE_UPDATED`, `NODE_DELETED`, `NODE_TAGS_SET` |
| Edge | `EDGE_CREATED`, `EDGE_UPDATED` (`whileSuggested: true` when a suggestion was edited), `EDGE_ACCEPTED`, `EDGE_REJECTED`, `EDGE_DELETED` |
| Topic | `TOPIC_CREATED`, `TOPIC_UPDATED`, `TOPIC_DELETED` |
| Tag | `TAG_CREATED`, `TAG_DELETED` |
| Note | `NOTE_CREATED`, `NOTE_UPDATED`, `NOTE_DELETED` (note text is not copied into events) |

### WebSocket topics (STOMP over `/ws`)

The handshake at `/ws` is public; the client must send `Authorization: Bearer <accessToken>` in the STOMP
`CONNECT` frame, and every `SUBSCRIBE` is checked against workspace membership. Clients only listen (`SEND` is
refused). Messages are sent after the database commit, in order per client, and always look like
`{ "type": ..., "workspaceId": ..., "data": ... }`.

| Topic | type | data |
|---|---|---|
| /topic/workspaces/{wid}/actions | `ACTION_UPDATED` | the action, same shape as `GET /actions/{id}` (QUEUED, WAITING_APPROVAL, RUNNING, DONE, FAILED, REJECTED) |
| /topic/workspaces/{wid}/agents | `AGENT_UPDATED` | the agent card, same shape as one item of `GET /agents` (state, scores, spawned, retired, merged) |
| /topic/workspaces/{wid}/map | `MAP_EVENT` | one map event: `eventType`, `entityType`, `entityId`, actor user or agent, `payload` |
| /topic/workspaces/{wid}/runs | `RUN_UPDATED` | a run changed status (QUEUED, RUNNING, SUCCEEDED, FAILED, CANCELLED) |
| /topic/workspaces/{wid}/runs/{rid}/log | `RUN_LOG` | one log line: `runId`, `stream` (stdout or stderr), `line` |
| /user/queue/notifications | (later) | Personal messages, e.g. "an action needs your approval" |

The broker is in memory, so this runs on one backend instance; several instances would need a RabbitMQ or Redis relay.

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
    AGENTS ||--o{ AGENT_TASK_SCORES : "scored per task type"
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
        string strategy
        string state
        float score
    }
    AGENT_TASK_SCORES {
        uuid agent_id PK
        string task_type PK
        float score
        int rated_count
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
│   ├── src/main/resources/db/changelog/   Liquibase changelog (SQL changesets)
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
├── samples/              Demo data, e.g. Dropout on two-moons (script, seed nodes, reference metrics)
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
| runner | ./runner | 8000 | Published on 127.0.0.1 only while the backend runs on the host; 1 GB, 1 CPU, read-only root |
| ollama | ollama/ollama | 11434 | Volume `ollama` for downloaded models |

### Frontend

```text
frontend/src/
├── api/          axios client (token refresh, error body to ApiError), DTO types, TanStack Query hooks per area
├── store/        Zustand: authStore (tokens, user), uiStore (view, selection, open panels)
├── live/         STOMP connection and the code that writes live messages into the query cache
├── pages/        login, register, workspace list, workspace page
├── map/          React Flow canvas, topic view, list view, search, node drawer
├── agents/       agent panel: live feed, approvals, agent cards, run-task form
├── experiments/  experiment list and drawer, what-if bar, result charts, reproducibility card
└── lib/          layout (overlap check, grid placement, topic boxes), formatting
```

- **Server state** lives in TanStack Query, one key per resource. **UI state** (current view, selected node,
  open drawers) lives in Zustand. There is no second copy of server data.
- **Tokens**: the access token is kept in memory only; the refresh token is kept in `localStorage` so a reload keeps
  the user signed in. On a 401 the client refreshes once and retries; parallel requests share one refresh, because
  the backend rotates the refresh token on every use.
- **Live feed**: one STOMP connection per open workspace. `ACTION_UPDATED` and `AGENT_UPDATED` are written straight
  into the cached lists; `MAP_EVENT` and `RUN_UPDATED` mark the map or experiment queries stale so they are fetched
  again.
- **Canvas**: nodes keep their saved positions. A topic is drawn as a background box around its nodes, so no
  coordinate conversion is needed. Nodes that overlap (new nodes start at 0,0) are spread out in a grid per topic, and
  the positions are saved after the first drag. Suggested links are dashed with Accept and Reject on the link.
  Links attach to the side of a node that faces the other node, so they never loop behind it.
- **Working on the canvas** (like a drawing tool): the select tool (V) draws a selection box, Ctrl / Cmd / Shift +
  click adds or removes a node, Ctrl + A selects all; the hand tool (H), Space + drag or the middle mouse button
  moves the board; the wheel scrolls and Ctrl + wheel or a pinch zooms. Dragging from a dot on a node draws a link.
  Delete removes the selected nodes and links straight away (a link also has a delete button on its label).
  Ctrl / Cmd + Z (or the undo button in the toolbar) takes back moves, topic and importance changes, new links and
  deletes, newest first, up to 50 steps per page visit; Ctrl / Cmd + Shift + Z or Ctrl + Y does them again until a
  new change is made. The history lives in the browser (`store/undoStore.ts`): a
  deleted node is put back through the normal API with its content, tags, notes and accepted links, so it gets a new
  id, its notes show the person who undid as author, and experiment or memory references to it stay cleared. Older
  steps follow the new id. Topic frames act like frames: a node dropped
  inside a frame joins that topic, a node dragged out of its frame leaves it, and dragging the topic name moves the
  whole topic. The new position and topic go in one request per node. Clicking or dragging a node only selects it;
  a double-click (a tap on a phone) opens the node drawer, so it never covers the board while nodes are arranged.
  Several selected nodes open the selection panel (group into a topic, link two nodes, tag, importance, ask the agents, delete).
- **Phone**: below 768 px wide the page switches to tabs at the bottom (Map, Agents, Experiments), the list view is
  the default, and drawers open as full-screen sheets.
- **Dev setup**: Vite on port 5173 forwards `/api` and `/ws` to the backend on 8080, so the backend needs no CORS
  setup. In the compose setup nginx does the same.

---

## 9. Non-functional requirements

### Runs on an 8 GB laptop CPU

| Part | Estimate (phase 1) | Measured (phase 6) |
|---|---|---|
| Ollama, `qwen2.5:1.5b` + `nomic-embed-text` loaded | about 2.5 GB | 1.2 GB + 0.39 GB per `ollama ps`; container peak 2.44 GB, median 1.73 GB |
| backend JVM | about 700 MB | about 0.4 GB committed, working set 0.1-0.36 GB |
| postgres | about 300 MB | under 60 MB with a small workspace |
| Docker / WSL VM on Windows (holds the containers above plus Linux file cache) | not estimated | 3.6-3.9 GB, does not shrink by itself |
| runner (one run at a time, capped) | up to 1 GB | 34 MB idle; 125 MB peak on the two-moons sample (2000 epochs, 4.6 s), measured 3 Dec 2026 |
| frontend (nginx) | under 50 MB | measured with the nginx image (phase 11); the browser loads about 96 KB gzipped before the workspace page |

**How it was measured** (30 Nov 2026): the laptop the team develops on (i5-11400H, 6 cores, 7.74 GB RAM, Windows 11,
Docker Desktop with its default 3.7 GB VM), Ollama 0.40.19 in Docker on CPU only. Flow: import 6 real sources
(3 Wikipedia pages, the scikit-learn `make_moons` page, the arXiv dropout abstract page, the 30-page JMLR Dropout PDF)
plus 1 question, then SUMMARISE all, CLUSTER, and both Linkers. Memory sampled every ~3 s (117 samples) with
`docker stats`, `ollama ps`, the JVM process and Windows totals. Open apps: Docker Desktop and one desktop chat app
(about 2 GB); browser, Notion, Steam and the like were closed. A MySQL service (0.65 GB) kept running.

| Step | Time |
|---|---|
| Whole flow | 406 s |
| SUMMARISE, 6 documents (fetch + summary) | 366 s |
| per summary: short page, 1 chunk | 8.5 s and 14.4 s |
| per summary: Wikipedia article, 2-5 chunks | 40-90 s |
| per summary: 30-page PDF, 6 chunks (the cap) | 119 s |
| per summary: paper with an abstract, 1 call | 39-57 s |
| one model call once warm | 12-17 s |
| CLUSTER (embed 7 nodes, cluster, name) | 10 s |
| Linker with embeddings + 5 LLM reasons | 16 s |
| Linker with keywords (no LLM) | 2 s |

Windows used 6.8-7.3 GB of 7.74 GB during the run (lowest free: 0.4 GB) and kept paging in bursts (median 2,900
pages/s), but the run finished normally. **With everyday apps open it did not**: with Chrome, Notion, Steam, Razer and
Edge WebView running (22 GB committed on 7.7 GB of RAM), a single warm summary call took 147 s (0.3 tokens/s) instead
of 12-17 s.

**What this means for an 8 GB laptop**
- It works, but only with heavy apps closed. Say so in the demo setup and the README.
- The Docker VM is the biggest single user. Options, best first: set `LLM_PROVIDER=gemini` (no local model at all);
  run Ollama natively on Windows instead of in Docker (saves the VM's file cache; set `OLLAMA_URL` accordingly);
  limit the VM with `memory=4GB` in `%UserProfile%\.wslconfig`; or use `qwen2.5:0.5b` (about 0.7 GB less).
- The `ollama/ollama` image is 8.55 GB on disk because it ships GPU libraries we do not use.
- Similarity cut-offs were tuned on these real `nomic-embed-text` vectors: the three dropout sources score 0.78-0.92,
  overfitting vs regularization 0.82, dropout vs overfitting pages about 0.74, make_moons and the question 0.59-0.71.
  Clustering at 0.77 gives two sensible topics and leaves the dataset and the question alone; the first default of
  0.65 merged everything into one topic. Another embedding model needs its own cut-offs.

No GPU-only packages. Agent work runs on virtual threads, so waiting on the LLM does not block other requests.

### Security

- Passwords hashed with BCrypt. Short-lived access JWT (15 min, HS256, signed with `JWT_SECRET`) and refresh token
  (7 days). Refresh tokens are random, stored only as SHA-256 hashes, and single use: every refresh revokes the
  old one and returns a new pair.
- Workspace roles: OWNER (everything), EDITOR (edit map, run agents, approve), VIEWER (read only).
  Checked with method-level security on every service call, and on every WebSocket subscribe.
- Share links are random tokens, read-only, revocable, with optional expiry.
- Secrets only in `.env`, never in the repo.
- Runner sandbox: runs as a non-root user in its own container, one run at a time, per-run timeout (default 120 s)
  that kills the whole process group, memory, CPU-time, file-size and process limits, a fresh temp folder per run
  that is deleted afterwards, and no network: the pinned allowlist packages are installed in the image, and a socket
  guard blocks outgoing calls from scripts. The runner port is published on 127.0.0.1 only.
- Risky agent actions always pass through the approval queue unless the workspace owner allows auto-apply for known fixes.

### Testing strategy

| Level | Tools | What |
|---|---|---|
| Unit | JUnit 5, Mockito | Services, Controller choice, reward maths, error classifier, Telegram client and poller, live feed auth |
| Repository | Testcontainers (pgvector image) | Migrations, queries, vector and text search |
| Web | MockMvc, Spring Security test | Every endpoint, auth and role checks, error body. `PermissionMatrixTest` calls every workspace endpoint as a viewer (reads allowed, writes 403) and as a non-member (all 403) |
| LLM | Fake `LlmClient` | Agent logic without a real model |
| Runner | pytest | Timeouts, limits, allowlist, metrics and environment helpers |
| Frontend | Vitest, React Testing Library, MSW | Stores, hooks, key components |
| End to end | Playwright (Chrome) | The full example journey from paper to share link, against the real backend and runner |

The end-to-end test runs the backend with `LLM_PROVIDER=canned` (`CannedLlmClient`): fixed answers per prompt
type and hashed word vectors, so no model is needed and the text on screen is known. The similarity cut-offs are
lowered for it (`RESEARCHGRAPH_WORKERS_CLUSTERSIMILARITY` / `LINKSIMILARITY` = 0.3) because the real ones are
tuned for nomic-embed-text. The same setting can show the app on a machine without Ollama.

Coverage is measured on every build: JaCoCo for the backend (`mvnw verify` fails below the floor in `pom.xml`),
`@vitest/coverage-v8` for the web app and `pytest-cov` for the runner. GitHub Actions runs all four test suites on
every push and pull request; the end-to-end test runs locally.

Measured coverage (4 Dec 2026):

| Part | Lines | Branches |
|---|---|---|
| Backend | 92.8% (floor 90%) | 76.7% (floor 73%) |
| Web app | 81.0% (floor 78%) | 68.4% (floor 65%) |
| Runner | 87% | - |
