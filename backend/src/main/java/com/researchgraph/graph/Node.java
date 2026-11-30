package com.researchgraph.graph;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.Table;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.Array;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Entity
@Table(name = "nodes")
@Getter
@Setter
@NoArgsConstructor
public class Node extends BaseEntity {

    public static final int EMBEDDING_DIMENSIONS = 768;

    @Column(nullable = false)
    private UUID workspaceId;

    private UUID topicId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private NodeType type;

    @Column(nullable = false, length = 500)
    private String title;

    private String url;

    private String summary;

    private String content;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> metadata = new HashMap<>();

    // explicit names: the default naming turns a trailing capital into "posx"
    @Column(name = "pos_x", nullable = false)
    private double posX;

    @Column(name = "pos_y", nullable = false)
    private double posY;

    @Column(nullable = false)
    private int importance;

    @JdbcTypeCode(SqlTypes.VECTOR)
    @Array(length = EMBEDDING_DIMENSIONS)
    private float[] embedding;

    /** Model that produced the embedding; a different model means it must be embedded again. */
    @Column(length = 100)
    private String embeddingModel;

    private UUID createdBy;

    // loads tags for up to 100 nodes in one query instead of one query per node
    @BatchSize(size = 100)
    @ManyToMany
    @JoinTable(
            name = "node_tags",
            joinColumns = @JoinColumn(name = "node_id"),
            inverseJoinColumns = @JoinColumn(name = "tag_id"))
    private Set<Tag> tags = new HashSet<>();
}
