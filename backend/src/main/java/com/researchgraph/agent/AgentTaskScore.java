package com.researchgraph.agent;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.UpdateTimestamp;

/** How well one agent does one task type: a moving average of its rewards. */
@Entity
@Table(name = "agent_task_scores")
@IdClass(AgentTaskScore.Key.class)
@Getter
@Setter
@NoArgsConstructor
public class AgentTaskScore {

    @Id
    private UUID agentId;

    @Id
    @Enumerated(EnumType.STRING)
    @Column(length = 64)
    private TaskType taskType;

    @Column(nullable = false)
    private double score = Agent.START_SCORE;

    @Column(nullable = false)
    private int ratedCount;

    @UpdateTimestamp
    @Column(nullable = false)
    private Instant updatedAt;

    public AgentTaskScore(UUID agentId, TaskType taskType, double score) {
        this.agentId = agentId;
        this.taskType = taskType;
        this.score = score;
    }

    @Getter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private UUID agentId;
        private TaskType taskType;
    }
}
