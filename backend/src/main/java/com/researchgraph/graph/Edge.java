package com.researchgraph.graph;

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
@Table(name = "edges")
@Getter
@Setter
@NoArgsConstructor
public class Edge extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    @Column(nullable = false)
    private UUID sourceId;

    @Column(nullable = false)
    private UUID targetId;

    // free text such as RELATED, SOURCE_TOPIC, QUESTION_ANSWER
    @Column(nullable = false, length = 32)
    private String type = "RELATED";

    @Column(length = 200)
    private String label;

    private String reason;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private EdgeStatus status = EdgeStatus.ACCEPTED;

    private UUID createdByAgent;
}
