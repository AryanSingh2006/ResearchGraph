--liquibase formatted sql

--changeset researchgraph:002_map
--rollback DROP TABLE notes;
--rollback DROP TABLE node_tags;
--rollback DROP TABLE tags;
--rollback DROP TABLE edges;
--rollback DROP TABLE nodes;
--rollback DROP TABLE topics;

CREATE TABLE topics (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid         NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         varchar(200) NOT NULL,
    color        varchar(16),
    created_at   timestamptz  NOT NULL DEFAULT now(),
    updated_at   timestamptz  NOT NULL DEFAULT now()
);

CREATE TABLE nodes (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid             NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    topic_id     uuid             REFERENCES topics (id) ON DELETE SET NULL,
    type         varchar(16)      NOT NULL
        CHECK (type IN ('PAGE', 'PAPER', 'DATASET', 'CODE', 'NOTE', 'QUESTION', 'RESULT')),
    title        varchar(500)     NOT NULL,
    url          text,
    summary      text,
    content      text,
    metadata     jsonb            NOT NULL DEFAULT '{}',
    pos_x        double precision NOT NULL DEFAULT 0,
    pos_y        double precision NOT NULL DEFAULT 0,
    importance   integer          NOT NULL DEFAULT 0 CHECK (importance BETWEEN 0 AND 5),
    -- 768 dimensions = nomic-embed-text from Ollama
    embedding    vector(768),
    created_by   uuid             REFERENCES users (id) ON DELETE SET NULL,
    created_at   timestamptz      NOT NULL DEFAULT now(),
    updated_at   timestamptz      NOT NULL DEFAULT now()
);

-- created_by_agent gets its foreign key in V3, once the agents table exists
CREATE TABLE edges (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id     uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    source_id        uuid        NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    target_id        uuid        NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    type             varchar(32) NOT NULL DEFAULT 'RELATED',
    label            varchar(200),
    reason           text,
    status           varchar(16) NOT NULL DEFAULT 'ACCEPTED'
        CHECK (status IN ('SUGGESTED', 'ACCEPTED', 'REJECTED')),
    created_by_agent uuid,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ck_edges_no_self_loop CHECK (source_id <> target_id)
);

CREATE TABLE tags (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid         NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    name         varchar(100) NOT NULL,
    color        varchar(16),
    created_at   timestamptz  NOT NULL DEFAULT now(),
    updated_at   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ux_tags_name UNIQUE (workspace_id, name)
);

CREATE TABLE node_tags (
    node_id uuid NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    tag_id  uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (node_id, tag_id)
);

CREATE TABLE notes (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid        NOT NULL REFERENCES workspaces (id) ON DELETE CASCADE,
    node_id      uuid        NOT NULL REFERENCES nodes (id) ON DELETE CASCADE,
    author_id    uuid        REFERENCES users (id) ON DELETE SET NULL,
    kind         varchar(16) NOT NULL DEFAULT 'NOTE' CHECK (kind IN ('NOTE', 'HIGHLIGHT', 'COMMENT')),
    body         text        NOT NULL,
    -- the highlighted passage, only for kind = HIGHLIGHT
    quote        text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now()
);
