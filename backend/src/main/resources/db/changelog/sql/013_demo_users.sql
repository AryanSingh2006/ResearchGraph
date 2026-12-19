--liquibase formatted sql

--changeset researchgraph:013_demo_users
--rollback DROP INDEX ix_users_demo; ALTER TABLE users DROP COLUMN is_demo;

-- throwaway accounts created by the "Try the live demo" button; a scheduled job deletes them after a day
ALTER TABLE users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
CREATE INDEX ix_users_demo ON users (created_at) WHERE is_demo;
