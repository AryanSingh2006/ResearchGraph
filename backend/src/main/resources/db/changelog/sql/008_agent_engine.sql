--liquibase formatted sql

--changeset researchgraph:008_agent_engine
--rollback DROP INDEX ix_agent_actions_workspace_task;
--rollback DROP TABLE agent_task_scores;
--rollback ALTER TABLE agent_actions DROP CONSTRAINT ck_agent_actions_task_type;
--rollback ALTER TABLE agent_actions DROP COLUMN requested_by;
--rollback ALTER TABLE agent_actions DROP COLUMN redirected;
--rollback ALTER TABLE agents DROP COLUMN strategy;

-- Phase 5: agent engine. New columns and a per-task-type score table; earlier migrations stay as they are.

-- How the agent does its job, e.g. the two Linkers: 'embedding' and 'keyword'
ALTER TABLE agents ADD COLUMN strategy varchar(32) NOT NULL DEFAULT 'default';

ALTER TABLE agent_actions ADD COLUMN redirected boolean NOT NULL DEFAULT false;
ALTER TABLE agent_actions ADD COLUMN requested_by uuid REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE agent_actions ADD CONSTRAINT ck_agent_actions_task_type CHECK (task_type IN (
    'SUMMARISE', 'FIND_SOURCES', 'CLUSTER', 'SUGGEST_LINKS', 'PLAN_EXPERIMENT',
    'SETUP_ENV', 'RUN_EXPERIMENT', 'FIX_ERROR', 'COMPARE_RESULTS'));

-- An agent can be good at one task type and bad at another, so it is scored per task type.
-- agents.score keeps the average of these rows for the agent card.
CREATE TABLE agent_task_scores (
    agent_id    uuid             NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    task_type   varchar(64)      NOT NULL CHECK (task_type IN (
        'SUMMARISE', 'FIND_SOURCES', 'CLUSTER', 'SUGGEST_LINKS', 'PLAN_EXPERIMENT',
        'SETUP_ENV', 'RUN_EXPERIMENT', 'FIX_ERROR', 'COMPARE_RESULTS')),
    score       double precision NOT NULL DEFAULT 0.5 CHECK (score BETWEEN 0 AND 1),
    rated_count integer          NOT NULL DEFAULT 0,
    updated_at  timestamptz      NOT NULL DEFAULT now(),
    PRIMARY KEY (agent_id, task_type)
);

-- the spawn rule counts requests per task type in a workspace
CREATE INDEX ix_agent_actions_workspace_task ON agent_actions (workspace_id, task_type);
