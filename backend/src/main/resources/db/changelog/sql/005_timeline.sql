--liquibase formatted sql

--changeset researchgraph:005_timeline
--rollback DROP TABLE map_events;

-- append-only log of every map change, replayed by the timeline view
CREATE TABLE map_events (
    id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    workspace_id   uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    actor_user_id  uuid        REFERENCES users (id) ON DELETE SET NULL,
    actor_agent_id uuid        REFERENCES agents (id) ON DELETE SET NULL,
    event_type     varchar(48) NOT NULL,
    entity_type    varchar(32) NOT NULL,
    entity_id      uuid,
    payload        jsonb       NOT NULL DEFAULT '{}',
    created_at     timestamptz NOT NULL DEFAULT now()
);
