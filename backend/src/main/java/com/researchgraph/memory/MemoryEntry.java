package com.researchgraph.memory;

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
@Table(name = "memory_entries")
@Getter
@Setter
@NoArgsConstructor
public class MemoryEntry extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private MemoryOutcome outcome;

    private UUID runId;

    private UUID fixId;

    private UUID nodeId;

    private UUID agentId;

    @Column(nullable = false)
    private String summary;
}
