--liquibase formatted sql

--changeset researchgraph:004_experiments_memory
--rollback DROP TABLE memory_entries;
--rollback DROP TABLE fixes;
--rollback DROP TABLE experiment_runs;
--rollback DROP TABLE experiments;

CREATE TABLE experiments (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id     uuid         NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    source_node_id   uuid         REFERENCES nodes (id) ON DELETE SET NULL,
    title            varchar(300) NOT NULL,
    question         text,
    script           text,
    params           jsonb        NOT NULL DEFAULT '{}',
    -- metrics the paper reports, compared against each run by the Critic
    reported_metrics jsonb        NOT NULL DEFAULT '{}',
    created_by       uuid         REFERENCES users (id) ON DELETE SET NULL,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE experiment_runs (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    experiment_id  uuid        NOT NULL REFERENCES experiments (id) ON DELETE CASCADE,
    -- set for "what if" re-runs and retries, points at the run they came from
    parent_run_id  uuid        REFERENCES experiment_runs (id) ON DELETE SET NULL,
    status         varchar(16) NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED')),
    attempt        integer     NOT NULL DEFAULT 1 CHECK (attempt BETWEEN 1 AND 3),
    params         jsonb       NOT NULL DEFAULT '{}',
    metrics        jsonb,
    logs           text,
    error_class    varchar(32)
        CHECK (error_class IN ('MISSING_PACKAGE', 'VERSION_CONFLICT', 'DATA_NOT_FOUND',
                               'CONFIG_ERROR', 'TIMEOUT', 'UNKNOWN')),
    error_message  text,
    result_node_id uuid        REFERENCES nodes (id) ON DELETE SET NULL,
    started_at     timestamptz,
    finished_at    timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

-- the Fix Library is shared across workspaces on purpose
CREATE TABLE fixes (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    error_class      varchar(32)  NOT NULL
        CHECK (error_class IN ('MISSING_PACKAGE', 'VERSION_CONFLICT', 'DATA_NOT_FOUND',
                               'CONFIG_ERROR', 'TIMEOUT', 'UNKNOWN')),
    -- normalised error text, e.g. "No module named sklearn"
    error_signature  varchar(500) NOT NULL,
    description      text         NOT NULL,
    fix_steps        jsonb        NOT NULL DEFAULT '{}',
    times_used       integer      NOT NULL DEFAULT 0,
    times_succeeded  integer      NOT NULL DEFAULT 0,
    first_run_id     uuid         REFERENCES experiment_runs (id) ON DELETE SET NULL,
    created_by_agent uuid         REFERENCES agents (id) ON DELETE SET NULL,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ux_fixes_signature UNIQUE (error_class, error_signature)
);

CREATE TABLE memory_entries (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    outcome      varchar(16) NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'FIX')),
    run_id       uuid        REFERENCES experiment_runs (id) ON DELETE CASCADE,
    fix_id       uuid        REFERENCES fixes (id) ON DELETE SET NULL,
    node_id      uuid        REFERENCES nodes (id) ON DELETE SET NULL,
    agent_id     uuid        REFERENCES agents (id) ON DELETE SET NULL,
    summary      text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
