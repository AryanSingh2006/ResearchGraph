package com.researchgraph.agent;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "agent_actions")
@Getter
@Setter
@NoArgsConstructor
public class AgentAction extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    @Column(nullable = false)
    private UUID agentId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 64)
    private TaskType taskType;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ActionStatus status = ActionStatus.QUEUED;

    @Column(nullable = false)
    private boolean needsApproval;

    /** The person changed the plan before approving it; a success then earns 0.6 instead of 1.0. */
    @Column(nullable = false)
    private boolean redirected;

    @Column(length = 500)
    private String summary;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> payload = new HashMap<>();

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, Object> result;

    private Double reward;

    private UUID requestedBy;

    private UUID decidedBy;

    private Instant decidedAt;

    private Instant startedAt;

    private Instant finishedAt;
}
