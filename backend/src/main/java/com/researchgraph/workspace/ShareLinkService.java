package com.researchgraph.workspace;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.graph.MapSnapshotService;
import com.researchgraph.workspace.WorkspaceDtos.ShareLinkResponse;
import com.researchgraph.workspace.WorkspaceDtos.SharedWorkspaceResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only public links. The token is the only secret, so it is long and random. */
@Service
@RequiredArgsConstructor
public class ShareLinkService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String NOT_FOUND = "Share link not found or expired";

    private final ShareLinkRepository shareLinkRepository;
    private final WorkspaceRepository workspaceRepository;
    private final MapSnapshotService mapSnapshotService;

    //Gets the workspace shared link, newest first
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional(readOnly = true)
    public List<ShareLinkResponse> list(UUID workspaceId) {
        return shareLinkRepository.findByWorkspaceIdOrderByCreatedAtDesc(workspaceId).stream()
                .map(ShareLinkResponse::from)
                .toList();
    }

    //Make a new shareLink for this workspace using a secure random token which is url safe encode
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public ShareLinkResponse create(UUID workspaceId, Integer expiresInDays) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        ShareLink link = new ShareLink();
        link.setWorkspaceId(workspaceId);
        link.setToken(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes));
        link.setCreatedBy(CurrentUser.id());
        if (expiresInDays != null) {
            link.setExpiresAt(Instant.now().plus(Duration.ofDays(expiresInDays)));
        }
        return ShareLinkResponse.from(shareLinkRepository.saveAndFlush(link));
    }

    //Turns the link off, revoke = true and saving it in the db
    @PreAuthorize("@workspaceAccess.isOwner(#workspaceId)")
    @Transactional
    public void revoke(UUID workspaceId, UUID linkId) {
        ShareLink link = shareLinkRepository.findByIdAndWorkspaceId(linkId, workspaceId)
                .orElseThrow(() -> ApiException.notFound("Share link not found"));
        link.setRevoked(true);
        shareLinkRepository.save(link);
    }

    /** Public, no login: the workspace and its read-only map. */
    @Transactional(readOnly = true)
    public SharedWorkspaceResponse open(String token) {
        Instant now = Instant.now();
        ShareLink link = shareLinkRepository.findByTokenAndRevokedFalse(token)
                .filter(found -> found.getExpiresAt() == null || found.getExpiresAt().isAfter(now))
                .orElseThrow(() -> ApiException.notFound(NOT_FOUND));

        Workspace workspace = workspaceRepository.findById(link.getWorkspaceId())
                .orElseThrow(() -> ApiException.notFound(NOT_FOUND));
        return new SharedWorkspaceResponse(workspace.getId(), workspace.getName(), workspace.getDescription(),
                link.getExpiresAt(), mapSnapshotService.snapshot(workspace.getId()));
    }
}
