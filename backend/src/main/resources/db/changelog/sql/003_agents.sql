--liquibase formatted sql

--changeset researchgraph:003_agents
--rollback ALTER TABLE edges DROP CONSTRAINT fk_edges_created_by_agent;
--rollback DROP TABLE agent_actions;
--rollback DROP TABLE agents;

CREATE TABLE agents (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id  uuid             NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name          varchar(100)     NOT NULL,
    role          varchar(32)      NOT NULL
        CHECK (role IN ('READER', 'SCOUT', 'LIBRARIAN', 'LINKER', 'PLANNER',
                        'ENV_SETUP', 'RUNNER', 'DEBUGGER', 'CRITIC')),
    -- task type a specialist was spawned for; null for base agents
    specialty     varchar(64),
    state         varchar(16)      NOT NULL DEFAULT 'IDLE'
        CHECK (state IN ('IDLE', 'RUNNING', 'PAUSED', 'RETIRED')),
    score         double precision NOT NULL DEFAULT 0.5 CHECK (score BETWEEN 0 AND 1),
    rated_actions integer          NOT NULL DEFAULT 0,
    merged_into   uuid             REFERENCES agents (id) ON DELETE SET NULL,
    created_at    timestamptz      NOT NULL DEFAULT now(),
    updated_at    timestamptz      NOT NULL DEFAULT now()
);

CREATE TABLE agent_actions (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    agent_id       uuid        NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    task_type      varchar(64) NOT NULL,
    status         varchar(20) NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'WAITING_APPROVAL', 'RUNNING', 'DONE', 'FAILED', 'REJECTED')),
    needs_approval boolean     NOT NULL DEFAULT false,
    summary        varchar(500),
    payload        jsonb       NOT NULL DEFAULT '{}',
    result         jsonb,
    reward         double precision CHECK (reward BETWEEN 0 AND 1),
    decided_by     uuid        REFERENCES users (id) ON DELETE SET NULL,
    decided_at     timestamptz,
    started_at     timestamptz,
    finished_at    timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE edges
    ADD CONSTRAINT fk_edges_created_by_agent
        FOREIGN KEY (created_by_agent) REFERENCES agents (id) ON DELETE SET NULL;
