package com.researchgraph;

import static org.assertj.core.api.Assertions.assertThat;

import com.researchgraph.support.SharedPostgres;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import liquibase.Contexts;
import liquibase.LabelExpression;
import liquibase.Liquibase;
import liquibase.database.Database;
import liquibase.database.DatabaseFactory;
import liquibase.database.jvm.JdbcConnection;
import liquibase.resource.ClassLoaderResourceAccessor;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;

/**
 * Checks that every --rollback line really undoes its changeset: update, roll everything back, update again.
 * Runs in its own database so the schema the other tests share is never touched.
 */
class ChangelogRollbackTest {

    private static final String CHANGELOG = "db/changelog/db.changelog-master.yaml";
    private static final String DATABASE = "rollback_check";
    private static final int CHANGESETS = 12;
    private static final PostgreSQLContainer<?> POSTGRES = SharedPostgres.CONTAINER;

    @BeforeAll
    static void createDatabase() throws SQLException {
        execute("create database " + DATABASE);
    }

    @AfterAll
    static void dropDatabase() throws SQLException {
        execute("drop database if exists " + DATABASE);
    }

    @Test
    void everyChangesetRollsBackCleanlyAndAppliesAgain() throws Exception {
        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl().replace("/" + POSTGRES.getDatabaseName(), "/" + DATABASE),
                POSTGRES.getUsername(), POSTGRES.getPassword())) {
            Database database = DatabaseFactory.getInstance()
                    .findCorrectDatabaseImplementation(new JdbcConnection(connection));
            Liquibase liquibase = new Liquibase(CHANGELOG, new ClassLoaderResourceAccessor(), database);

            liquibase.update(new Contexts(), new LabelExpression());
            assertThat(appTables(connection)).contains("nodes", "agent_task_scores");

            liquibase.rollback(CHANGESETS, "");
            assertThat(appTables(connection)).isEmpty();
            assertThat(extensions(connection)).doesNotContain("vector", "pg_trgm");

            liquibase.update(new Contexts(), new LabelExpression());
            assertThat(appTables(connection)).contains("nodes", "agent_task_scores");
        }
    }

    /** Tables in public, without Liquibase's own bookkeeping tables. */
    private static List<String> appTables(Connection connection) throws SQLException {
        return strings(connection, "select table_name from information_schema.tables "
                + "where table_schema = 'public' and table_name not like 'databasechangelog%'");
    }

    private static List<String> extensions(Connection connection) throws SQLException {
        return strings(connection, "select extname from pg_extension");
    }

    private static List<String> strings(Connection connection, String sql) throws SQLException {
        List<String> values = new ArrayList<>();
        try (Statement statement = connection.createStatement(); ResultSet rows = statement.executeQuery(sql)) {
            while (rows.next()) {
                values.add(rows.getString(1));
            }
        }
        return values;
    }

    private static void execute(String sql) throws SQLException {
        try (Connection connection = DriverManager.getConnection(
                POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
             Statement statement = connection.createStatement()) {
            statement.execute(sql);
        }
    }
}
