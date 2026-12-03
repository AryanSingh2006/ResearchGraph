--liquibase formatted sql

--changeset researchgraph:011_experiment_engine
--rollback ALTER TABLE experiment_runs DROP COLUMN error_signature;
--rollback ALTER TABLE experiment_runs DROP COLUMN agent_action_id;
--rollback ALTER TABLE experiment_runs DROP COLUMN fix_id;
--rollback ALTER TABLE experiment_runs DROP COLUMN environment;
--rollback ALTER TABLE experiment_runs DROP COLUMN packages;
--rollback ALTER TABLE experiment_runs DROP COLUMN script;
--rollback ALTER TABLE experiments DROP COLUMN packages;
--rollback ALTER TABLE experiments DROP COLUMN plan;
--rollback ALTER TABLE experiments DROP COLUMN template;

-- template: which built-in script the plan uses (null when the user gave their own script)
ALTER TABLE experiments ADD COLUMN template varchar(64);
ALTER TABLE experiments ADD COLUMN plan text;
ALTER TABLE experiments ADD COLUMN packages jsonb NOT NULL DEFAULT '[]';

-- every run keeps its own copy of script and packages, because a fix can change them for the retry
ALTER TABLE experiment_runs ADD COLUMN script text;
ALTER TABLE experiment_runs ADD COLUMN packages jsonb NOT NULL DEFAULT '[]';
-- python and package versions the runner used
ALTER TABLE experiment_runs ADD COLUMN environment jsonb;
-- the fix that produced this retry
ALTER TABLE experiment_runs ADD COLUMN fix_id uuid REFERENCES fixes (id) ON DELETE SET NULL;
-- the RUN_EXPERIMENT action that runs (or ran) it
ALTER TABLE experiment_runs ADD COLUMN agent_action_id uuid REFERENCES agent_actions (id) ON DELETE SET NULL;
ALTER TABLE experiment_runs ADD COLUMN error_signature varchar(500);
