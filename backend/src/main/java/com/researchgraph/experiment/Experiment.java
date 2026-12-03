package com.researchgraph.experiment;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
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
@Table(name = "experiments")
@Getter
@Setter
@NoArgsConstructor
public class Experiment extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    private UUID sourceNodeId;

    @Column(nullable = false, length = 300)
    private String title;

    private String question;

    private String script;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> params = new HashMap<>();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> reportedMetrics = new HashMap<>();

    private UUID createdBy;

    /** Built-in script template the plan uses; null when the user gave their own script. */
    @Column(length = 64)
    private String template;

    private String plan;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private List<String> packages = new ArrayList<>();
}
