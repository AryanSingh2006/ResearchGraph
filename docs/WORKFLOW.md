# How ResearchGraph works, step by step

This page is for everyone on the team, not only the backend people.
Colours mean the same thing as in [ARCHITECTURE.md](ARCHITECTURE.md):
pink = you, blue = the web app, green = the server and its agents, yellow = the runner and AI model, purple = the database.

A few words we use a lot:

- **Node**: one box on the map, such as a paper, a web page, a dataset, a note or a result.
- **Agent**: a small helper program with one job, for example "summarise this paper".
- **Controller**: the part of the server that decides which agent gets which job.
- **Fix Library**: a saved list of errors we have seen before and the fixes that worked.
- **Runner**: a separate program that runs experiment code with strict time and memory limits.

---

## 1. The big picture in 6 steps

```mermaid
flowchart LR
    S1("Collect<br/>add papers, tabs, datasets and questions")
    S2("Organise<br/>agents group sources into topics")
    S3("Understand<br/>agents summarise and suggest links")
    S4("Experiment<br/>agents plan and run a reproduction")
    S5("Learn<br/>every success, failure and fix is saved")
    S6("Share<br/>export the map or send a link")

    S1 --> S2 --> S3 --> S4 --> S5 --> S6

    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    classDef frontend fill:#DCEBFA,stroke:#5B8DC9,stroke-width:1px,color:#1F2933
    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef runner fill:#FFF1D6,stroke:#D4A24C,stroke-width:1px,color:#1F2933
    classDef database fill:#ECE4F7,stroke:#8C6BB8,stroke-width:1px,color:#1F2933
    class S1 user
    class S2 backend
    class S3,S4 runner
    class S5 database
    class S6 frontend
```

Each box is coloured by the part of the system that does most of the work in that step.

**In simple words**

You bring in your sources: a paper, some open tabs, a dataset and the question you care about.
The agents sort them into topics and suggest how they connect, and you decide which links to keep.
Then the agents turn the paper into a small experiment and run it on your laptop.
Whatever happens, good or bad, is saved so the next run is easier.
At the end you can export the whole map or share it with your team.

| Step | What the user sees | What happens behind the scenes |
|---|---|---|
| Collect | New boxes appear on the canvas | Nodes are saved, the Chrome extension calls the import endpoint |
| Organise | Boxes move into coloured topic groups | Librarian makes embeddings (number lists that capture meaning) and clusters them |
| Understand | Summaries on nodes, dashed suggested links | Reader and Linker call the local AI model |
| Experiment | A plan to approve, then a live log | Planner writes a script, Runner sends it to the runner service |
| Learn | Result nodes, a reproducibility card, fix badges | Runs, metrics and fixes go into the database and Fix Library |
| Share | A download or a share link | Export module builds Markdown, PDF or JSON |

---

## 2. The full user journey

The example: reproduce the Dropout paper (Srivastava et al., 2014) on the small "two-moons" dataset.

```mermaid
sequenceDiagram
    autonumber
    box rgb(253,226,228) You
        participant R as Researcher
    end
    box rgb(220,235,250) App
        participant W as Workspace App
    end
    box rgb(227,241,223) Brain
        participant C as Controller
        participant A as Reader/Librarian/Linker
        participant P as Planner
        participant D as Debugger
        participant CR as Critic
    end
    box rgb(255,241,214) Hands
        participant RU as Runner
    end
    box rgb(236,228,247) Memory
        participant DB as Database
    end

    R->>W: Add Dropout paper and question "does dropout help on two-moons?"
    W->>C: New paper node and question node
    C->>A: Read, summarise and cluster
    A->>DB: Save summary, topics and suggested links
    C-->>W: Live update with topics and suggested links
    R->>W: Accept 4 links, reject 1
    W->>C: Link decisions
    C->>DB: Update Linker score
    C->>P: Plan a reproduction
    P-->>C: Plan with script, packages and dataset
    C-->>W: Plan waiting for approval
    Note over R,W: You approve here
    R->>W: Approve plan
    W->>C: Approved
    C->>RU: Run experiment
    RU-->>C: Failed, No module named sklearn
    C->>D: Fix this error
    D->>DB: Search Fix Library, no match
    D-->>C: New fix, install scikit-learn
    D->>DB: Save fix to Fix Library
    Note over D,DB: Failure becomes memory
    C->>RU: Retry with the fix
    RU-->>C: Success, accuracy with and without dropout
    C->>DB: Save run, metrics and plot as linked nodes
    C->>CR: Compare with the paper
    CR->>DB: Save reproducibility card with the gap explained
    C-->>W: Result nodes and card appear on the map
    R->>W: What if dropout is 0.5 instead of 0.2?
    W->>C: What-if request
    C->>DB: Look up fixes for this setup
    DB-->>C: Known fix, install scikit-learn
    C->>RU: Re-run with the new value and the known fix
    Note over C,RU: Fix reused, no repeat error
    RU-->>C: Success
    C->>DB: Save new run linked to the first one
    C-->>W: Updated comparison
    R->>W: Export or share
    W->>DB: Load map, notes and results (through the server)
    DB-->>W: Export file
    W-->>R: Download or share link
```

**In simple words**

You add the paper and your question, and the agents read it and sort it for you.
You stay in charge: you keep or drop the suggested links and you approve the plan before any code runs.
The first run breaks because a package is missing, which happens all the time in real research.
The Debugger fixes it and writes the fix down, so when you ask "what if" and run again, the same error never comes back.
At the end, results, the comparison with the paper and your notes are all on one map that you can share.

| Step | What the user sees | What happens behind the scenes |
|---|---|---|
| 1-5 | Paper appears, then a summary and topic groups | Reader and Librarian run on the local AI model |
| 6-8 | Dashed links turn solid or disappear | Edge status changes, the Linker gets a reward |
| 9-13 | A plan card with Approve and Reject | Planner writes the plan, the action waits in the approval queue |
| 14-19 | Red "failed" line, then "fixed" in the agent panel | Error classified as MISSING_PACKAGE, new fix saved to the Fix Library |
| 20-25 | Result nodes and a reproducibility card | Metrics saved, Critic compares with the numbers in the paper |
| 26-33 | A second result linked to the first | Known fix applied before the run, so it works first time |
| 34-37 | A file download or a link | Export module builds the document |

---

## 3. Self-healing experiment loop

```mermaid
flowchart TB
    RUN("Run experiment<br/>in the runner")
    OK{"Did it work?"}
    CLS("Classify the error<br/>package, version, data, config, timeout")
    KNOWN{"Fix already in<br/>the Fix Library?"}
    APPLY("Apply the known fix")
    DBG("Ask the Debugger<br/>for a new fix")
    NEED{"Does the fix<br/>need approval?"}
    ASK("Ask the researcher<br/>web or Telegram")
    TRIES{"Tries left?<br/>max 3"}
    SAVEOK("Save outcome<br/>run, metrics, fix that worked")
    SAVEBAD("Save as a failure<br/>so it is not tried again blindly")

    RUN --> OK
    OK -->|"yes"| SAVEOK
    OK -->|"no"| CLS
    CLS --> KNOWN
    KNOWN -->|"yes"| APPLY
    KNOWN -->|"no"| DBG
    DBG --> NEED
    NEED -->|"yes"| ASK
    NEED -->|"no"| TRIES
    ASK -->|"approved"| TRIES
    ASK -->|"rejected"| SAVEBAD
    APPLY --> TRIES
    TRIES -->|"yes, retry"| RUN
    TRIES -->|"no"| SAVEBAD

    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef runner fill:#FFF1D6,stroke:#D4A24C,stroke-width:1px,color:#1F2933
    classDef database fill:#ECE4F7,stroke:#8C6BB8,stroke-width:1px,color:#1F2933
    class RUN runner
    class OK,CLS,APPLY,DBG,NEED,TRIES backend
    class KNOWN,SAVEOK,SAVEBAD database
    class ASK user
```

**In simple words**

When an experiment breaks, the system first works out what kind of error it is
(missing package, version clash, out of memory, timeout, data or config error).
If it has seen this error before, it reuses the fix that worked last time; with the workspace setting
`autoApplyKnownFixes` on, that happens without asking you.
If not, the Debugger agent tries a built-in playbook fix (install an allowed package, halve the batch or data
size, shorten training) and only then asks the AI model. New fixes wait for your approval, and a fix that rewrites
part of the script makes the next run wait for approval too.
It tries at most 3 times, so it never loops forever.
Either way the outcome is saved, and a new fix that worked goes into the Fix Library for every future project.

| Step | What the user sees | What happens behind the scenes |
|---|---|---|
| Run | Live log lines in the agent panel | Runner executes the script with time and memory limits |
| Classify | A label such as "missing package" | Error classifier matches the log against known patterns |
| Known fix | "Fix reused" badge | Fix Library lookup by error type and signature |
| New fix | A fix card to approve | Debugger asks the AI model, then the fix waits in the approval queue |
| Retry | Attempt counter, e.g. 2 of 3 | A new run (attempt + 1) with the fix applied, linked to the failed one |
| Save | Green or red result node | Run, fix and outcome stored as memory entries |

---

## 4. How agents are rated and replaced

```mermaid
flowchart LR
    RES("Agent finishes a job<br/>or you decide on its link")
    REW("Reward<br/>accepted or success 1.0<br/>edited 0.6, failure 0.2<br/>rejected 0.0")
    SC("Score update for that task type<br/>new = 0.8 x old + 0.2 x reward")
    LOW{"Below 0.35 after<br/>10 rated jobs of this type?<br/>(demo: 3)"}
    SAME{"Active agent with<br/>same role and strategy?"}
    OTHER{"Another active agent<br/>can do this task?"}
    MERGE("Merge<br/>into the stronger agent")
    RETIRE("Retire<br/>no more tasks")
    KEEP("Keep working<br/>higher score gets more tasks")
    REP{"Task type asked for<br/>5 or more times? (demo: 2)"}
    SPAWN("Spawn a specialist<br/>copy of the best agent")

    RES --> REW --> SC --> LOW
    LOW -->|"yes"| SAME
    LOW -->|"no"| KEEP
    SAME -->|"yes"| MERGE
    SAME -->|"no"| OTHER
    OTHER -->|"yes"| RETIRE
    OTHER -->|"no, it is the last one"| KEEP
    RES --> REP
    REP -->|"yes"| SPAWN

    classDef user fill:#FDE2E4,stroke:#C9737D,stroke-width:1px,color:#1F2933
    classDef backend fill:#E3F1DF,stroke:#6BA368,stroke-width:1px,color:#1F2933
    classDef database fill:#ECE4F7,stroke:#8C6BB8,stroke-width:1px,color:#1F2933
    class RES,LOW,SAME,OTHER,MERGE,RETIRE,KEEP,REP,SPAWN backend
    class REW user
    class SC database
```

The reward box is pink because the reward mostly comes from your decisions (accept, edit, reject).

**In simple words**

Every agent has a score for each kind of job, like a rating for a delivery driver.
When you accept its work or its job succeeds, that score goes up. When you reject it or it fails, the score goes down.
New results count more than old ones, so an agent can recover.
An agent that stays bad at a job is merged into a twin that does it better, or retired if a different agent can do
the job; the last agent for a job is always kept.
If the same kind of job keeps coming up, the Controller creates a specialist agent just for that job.

| Step | What the user sees | What happens behind the scenes |
|---|---|---|
| Reward | Nothing extra, you just accept, edit, reject or approve | Reward stored on the action, or on the link decision for Linkers |
| Score update | Score bar on the agent card moves | Moving average updated for that agent and task type (`agent_task_scores`) |
| Retire or merge | Agent card greys out | Agent set to RETIRED; on merge its history moves to the stronger twin |
| Spawn | A new "specialist" agent card appears | Copy of the best agent for that task type |
| Choosing agents | Better agents show up more in the feed | Controller picks the highest score for that task type, sometimes a random one to keep testing the others |

---

## Explain it in 30 seconds

> ResearchGraph turns a messy pile of papers, tabs and notes into one visual map that a team of AI agents helps you build.
> The agents read and group your sources, suggest how they connect, and turn a paper into a real experiment that runs on a normal laptop, fully offline.
> When an experiment breaks, the system fixes it, remembers the fix and never makes the same mistake twice, while you approve every risky step from the browser or your phone.
> Agents earn a score from your feedback, so weak ones are retired and useful specialists are added, and everything you learn can be exported or shared in one click.
