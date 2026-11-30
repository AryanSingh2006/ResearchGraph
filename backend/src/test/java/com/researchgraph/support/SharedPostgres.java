package com.researchgraph.support;

import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

/** One pgvector container for the whole test run, shared by the repository and API test bases. */
public final class SharedPostgres {

    public static final PostgreSQLContainer<?> CONTAINER = new PostgreSQLContainer<>(
            DockerImageName.parse("pgvector/pgvector:pg16").asCompatibleSubstituteFor("postgres"));

    static {
        CONTAINER.start();
    }

    private SharedPostgres() {
    }
}
