-- Full text search: weighted tsvector kept up to date by Postgres itself
ALTER TABLE nodes
    ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('english'::regconfig, coalesce(title, '')), 'A') ||
        setweight(to_tsvector('english'::regconfig, coalesce(summary, '')), 'B') ||
        setweight(to_tsvector('english'::regconfig, coalesce(content, '')), 'C')
    ) STORED;
CREATE INDEX ix_nodes_search_vector ON nodes USING gin (search_vector);

ALTER TABLE notes
    ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
        to_tsvector('english'::regconfig, coalesce(body, '') || ' ' || coalesce(quote, ''))
    ) STORED;
CREATE INDEX ix_notes_search_vector ON notes USING gin (search_vector);

-- Trigram indexes: typo-tolerant matching on short names
CREATE INDEX ix_nodes_title_trgm ON nodes USING gin (title gin_trgm_ops);
CREATE INDEX ix_tags_name_trgm ON tags USING gin (name gin_trgm_ops);
CREATE INDEX ix_topics_name_trgm ON topics USING gin (name gin_trgm_ops);

-- Vector index for "find similar nodes" (cosine distance)
CREATE INDEX ix_nodes_embedding ON nodes USING hnsw (embedding vector_cosine_ops);

-- Foreign keys and common filters
CREATE INDEX ix_workspaces_owner ON workspaces (owner_id);
CREATE INDEX ix_workspace_members_user ON workspace_members (user_id);
CREATE INDEX ix_share_links_workspace ON share_links (workspace_id);
CREATE INDEX ix_topics_workspace ON topics (workspace_id);
CREATE INDEX ix_nodes_workspace ON nodes (workspace_id);
CREATE INDEX ix_nodes_topic ON nodes (topic_id);
CREATE INDEX ix_edges_workspace_status ON edges (workspace_id, status);
CREATE INDEX ix_edges_source ON edges (source_id);
CREATE INDEX ix_edges_target ON edges (target_id);
CREATE INDEX ix_node_tags_tag ON node_tags (tag_id);
CREATE INDEX ix_notes_node ON notes (node_id);
CREATE INDEX ix_notes_workspace ON notes (workspace_id);
CREATE INDEX ix_agents_workspace ON agents (workspace_id);
CREATE INDEX ix_agent_actions_workspace_status ON agent_actions (workspace_id, status);
CREATE INDEX ix_agent_actions_agent ON agent_actions (agent_id);
CREATE INDEX ix_experiments_workspace ON experiments (workspace_id);
CREATE INDEX ix_experiment_runs_experiment ON experiment_runs (experiment_id);
CREATE INDEX ix_memory_entries_workspace ON memory_entries (workspace_id);
CREATE INDEX ix_memory_entries_run ON memory_entries (run_id);
CREATE INDEX ix_map_events_workspace_created ON map_events (workspace_id, created_at);
