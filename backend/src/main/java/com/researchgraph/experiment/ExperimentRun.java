package com.researchgraph.experiment;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "experiment_runs")
@Getter
@Setter
@NoArgsConstructor
public class ExperimentRun extends BaseEntity {

    public static final int MAX_ATTEMPTS = 3;

    @Column(nullable = false)
    private UUID experimentId;

    /** Run this one was retried or "what if"-ed from. */
    private UUID parentRunId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private RunStatus status = RunStatus.QUEUED;

    @Column(nullable = false)
    private int attempt = 1;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> params = new HashMap<>();

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> metrics;

    private String logs;

    @Enumerated(EnumType.STRING)
    @Column(length = 32)
    private ErrorClass errorClass;

    private String errorMessage;

    private UUID resultNodeId;

    private Instant startedAt;

    private Instant finishedAt;

    private String script;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private List<String> packages = new ArrayList<>();

    /** Python and package versions the runner used. */
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> environment;

    /** The fix that produced this retry. */
    private UUID fixId;

    private UUID agentActionId;

    @Column(length = 500)
    private String errorSignature;
}
