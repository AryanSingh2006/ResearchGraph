--liquibase formatted sql

--changeset researchgraph:009_embedding_model
--rollback ALTER TABLE nodes DROP COLUMN embedding_model;

-- Which model made nodes.embedding. Vectors from different models (e.g. Ollama vs Gemini) cannot be compared,
-- so a node whose embedding came from another model is embedded again.
ALTER TABLE nodes ADD COLUMN embedding_model varchar(100);
