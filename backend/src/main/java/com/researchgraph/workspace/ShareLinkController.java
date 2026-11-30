package com.researchgraph.workspace;

import com.researchgraph.workspace.WorkspaceDtos.ShareLinkRequest;
import com.researchgraph.workspace.WorkspaceDtos.ShareLinkResponse;
import com.researchgraph.workspace.WorkspaceDtos.SharedWorkspaceResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Share links")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ShareLinkController {

    private final ShareLinkService shareLinkService;

    @GetMapping("/workspaces/{workspaceId}/share-links")
    public List<ShareLinkResponse> list(@PathVariable UUID workspaceId) {
        return shareLinkService.list(workspaceId);
    }

    @PostMapping("/workspaces/{workspaceId}/share-links")
    @ResponseStatus(HttpStatus.CREATED)
    public ShareLinkResponse create(@PathVariable UUID workspaceId,
                                    @Valid @RequestBody(required = false) ShareLinkRequest request) {
        return shareLinkService.create(workspaceId, request == null ? null : request.expiresInDays());
    }

    @DeleteMapping("/workspaces/{workspaceId}/share-links/{linkId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@PathVariable UUID workspaceId, @PathVariable UUID linkId) {
        shareLinkService.revoke(workspaceId, linkId);
    }

    @SecurityRequirements
    @GetMapping("/shared/{token}")
    public SharedWorkspaceResponse open(@PathVariable String token) {
        return shareLinkService.open(token);
    }
}
