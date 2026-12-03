package com.researchgraph.support;

import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.workspace.Workspace;
import com.researchgraph.workspace.WorkspaceRepository;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Runs the Liquibase changelog against a real pgvector Postgres, then Hibernate validates every entity against that schema.
 * One container is shared by all test classes; each test rolls back its own data.
 */
@DataJpaTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
public abstract class PostgresTestBase {

    @ServiceConnection
    static final PostgreSQLContainer<?> POSTGRES = SharedPostgres.CONTAINER;

    @Autowired
    protected TestEntityManager em;

    @Autowired
    protected JdbcTemplate jdbc;

    @Autowired
    protected UserRepository userRepository;

    @Autowired
    protected WorkspaceRepository workspaceRepository;

    protected User newUser() {
        User user = new User();
        user.setEmail("user-" + UUID.randomUUID() + "@example.com");
        user.setPasswordHash("not-a-real-hash");
        user.setDisplayName("Test User " + UUID.randomUUID());
        return userRepository.saveAndFlush(user);
    }

    protected Workspace newWorkspace() {
        Workspace workspace = new Workspace();
        workspace.setOwnerId(newUser().getId());
        workspace.setName("Dropout reproduction");
        return workspaceRepository.saveAndFlush(workspace);
    }

    /** Pushes pending writes and empties the cache, so the next read really comes from Postgres. */
    protected void flushAndClear() {
        em.flush();
        em.clear();
    }
}
