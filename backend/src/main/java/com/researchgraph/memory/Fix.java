package com.researchgraph.memory;

import com.researchgraph.common.BaseEntity;
import com.researchgraph.experiment.ErrorClass;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** One entry of the Fix Library. Shared across workspaces. */
@Entity
@Table(name = "fixes")
@Getter
@Setter
@NoArgsConstructor
public class Fix extends BaseEntity {

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 32)
    private ErrorClass errorClass;

    @Column(nullable = false, length = 500)
    private String errorSignature;

    @Column(nullable = false)
    private String description;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(nullable = false)
    private Map<String, Object> fixSteps = new HashMap<>();

    @Column(nullable = false)
    private int timesUsed;

    @Column(nullable = false)
    private int timesSucceeded;

    private UUID firstRunId;

    private UUID createdByAgent;
}
