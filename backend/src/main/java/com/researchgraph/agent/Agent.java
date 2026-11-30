package com.researchgraph.agent;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "agents")
@Getter
@Setter
@NoArgsConstructor
public class Agent extends BaseEntity {

    public static final double START_SCORE = 0.5;
    public static final String DEFAULT_STRATEGY = "default";

    @Column(nullable = false)
    private UUID workspaceId;

    @Column(nullable = false, length = 100)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private AgentRole role;

    /** How it does the job; picks the worker bean together with the role. */
    @Column(nullable = false, length = 32)
    private String strategy = DEFAULT_STRATEGY;

    /** Task type a specialist was spawned for; null for base agents. */
    @Column(length = 64)
    private String specialty;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private AgentState state = AgentState.IDLE;

    /** Average of the agent's task-type scores, shown on the agent card. */
    @Column(nullable = false)
    private double score = START_SCORE;

    @Column(nullable = false)
    private int ratedActions;

    private UUID mergedInto;
}
