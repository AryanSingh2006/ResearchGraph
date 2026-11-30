package com.researchgraph.workspace;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "share_links")
@Getter
@Setter
@NoArgsConstructor
public class ShareLink extends BaseEntity {

    @Column(nullable = false)
    private UUID workspaceId;

    @Column(nullable = false, unique = true, length = 64)
    private String token;

    private UUID createdBy;

    private Instant expiresAt;

    @Column(nullable = false)
    private boolean revoked;
}
