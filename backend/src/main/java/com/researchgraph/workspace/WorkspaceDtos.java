package com.researchgraph.workspace;

import com.researchgraph.graph.GraphDtos.MapSnapshot;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

public final class WorkspaceDtos {

    private WorkspaceDtos() {
    }

    public record WorkspaceRequest(
            @NotBlank @Size(max = 200) String name,
            @Size(max = 2000) String description) {
    }

    /** Every field is optional; only the ones sent are changed. */
    public record WorkspaceUpdateRequest(
            @Size(max = 200) @Pattern(regexp = ".*\\S.*", message = "must not be blank") String name,
            @Size(max = 2000) String description,
            Map<String, Object> settings) {
    }

    public record WorkspaceResponse(
            UUID id,
            String name,
            String description,
            Map<String, Object> settings,
            UUID ownerId,
            WorkspaceRole myRole,
            Instant createdAt,
            Instant updatedAt) {

        static WorkspaceResponse from(Workspace workspace, WorkspaceRole myRole) {
            return new WorkspaceResponse(workspace.getId(), workspace.getName(), workspace.getDescription(),
                    workspace.getSettings(), workspace.getOwnerId(), myRole,
                    workspace.getCreatedAt(), workspace.getUpdatedAt());
        }
    }

    public record MemberRequest(@NotBlank @Email String email, @NotNull WorkspaceRole role) {
    }

    public record MemberRoleRequest(@NotNull WorkspaceRole role) {
    }

    public record MemberResponse(UUID userId, String email, String displayName, WorkspaceRole role, Instant joinedAt) {
    }

    /** No expiresInDays means the link never expires (it can still be revoked). */
    public record ShareLinkRequest(@Min(1) @Max(365) Integer expiresInDays) {
    }

    public record ShareLinkResponse(UUID id, String token, String path, Instant expiresAt, boolean revoked,
                                    Instant createdAt) {

        static ShareLinkResponse from(ShareLink link) {
            return new ShareLinkResponse(link.getId(), link.getToken(), "/api/v1/shared/" + link.getToken(),
                    link.getExpiresAt(), link.isRevoked(), link.getCreatedAt());
        }
    }

    public record SharedWorkspaceResponse(UUID workspaceId, String name, String description, Instant expiresAt,
                                          MapSnapshot map) {
    }
}
