--liquibase formatted sql

--changeset researchgraph:010_unique_display_name
--rollback DROP INDEX ux_users_display_name;

-- Display names are unique ignoring case. AuthService checks first for a clear message;
-- this index stops two sign-ups with the same name that arrive at the same moment.
CREATE UNIQUE INDEX ux_users_display_name ON users (lower(display_name));
