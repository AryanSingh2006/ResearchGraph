--liquibase formatted sql

--changeset researchgraph:012_telegram
--rollback DROP TABLE telegram_links;

-- one Telegram chat per user; the bot acts as that user for /approve and /reject
CREATE TABLE telegram_links (
    user_id   uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    chat_id   bigint NOT NULL UNIQUE,
    linked_at timestamptz NOT NULL DEFAULT now()
);
