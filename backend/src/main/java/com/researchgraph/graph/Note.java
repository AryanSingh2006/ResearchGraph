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
@Table(name = "notes")
@Getter
@Setter
@NoArgsConstructor
public class Note extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    @Column(nullable = false)
    private UUID nodeId;

    private UUID authorId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private NoteKind kind = NoteKind.NOTE;

    @Column(nullable = false)
    private String body;

    private String quote;
}
