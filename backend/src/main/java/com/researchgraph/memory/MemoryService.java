package com.researchgraph.memory;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.ErrorClass;
import com.researchgraph.experiment.ExperimentRunRepository;
import com.researchgraph.memory.MemoryDtos.FixDetail;
import com.researchgraph.memory.MemoryDtos.FixResponse;
import com.researchgraph.memory.MemoryDtos.FixUse;
import com.researchgraph.memory.MemoryDtos.MemoryEntryResponse;
import com.researchgraph.workspace.Workspace;
import com.researchgraph.workspace.WorkspaceRepository;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The Fix Library (shared by every workspace, so a fix found once helps everyone) and each workspace's memory of
 * successes, failures and fixes. Fix entries hold only the error and the steps; where a fix was used is shown for
 * your own workspaces only.
 */
@Service
@RequiredArgsConstructor
public class MemoryService {

    private final FixRepository fixRepository;
    private final MemoryEntryRepository memoryRepository;
    private final ExperimentRunRepository runRepository;
    private final WorkspaceRepository workspaceRepository;

    @Transactional(readOnly = true)
    public List<FixResponse> fixes(ErrorClass errorClass) {
        List<Fix> fixes = errorClass == null
                ? fixRepository.findAll(Sort.by(Sort.Order.desc("timesSucceeded"), Sort.Order.desc("timesUsed")))
                : fixRepository.findByErrorClassOrderByTimesSucceededDesc(errorClass);
        return fixes.stream().map(FixResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public FixDetail fix(UUID fixId) {
        Fix fix = fixRepository.findById(fixId).orElseThrow(() -> ApiException.notFound("Fix not found"));
        List<UUID> mine = workspaceRepository.findAllForMember(CurrentUser.id()).stream().map(Workspace::getId).toList();
        List<FixUse> uses = mine.isEmpty() ? List.of() : runRepository.findFixUses(fixId, mine).stream()
                .map(run -> new FixUse(run.getId(), run.getExperimentId(), run.getAttempt(), run.getStatus().name(),
                        run.getCreatedAt()))
                .toList();
        return new FixDetail(FixResponse.from(fix), uses);
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<MemoryEntryResponse> memory(UUID workspaceId, MemoryOutcome outcome, int limit) {
        PageRequest page = PageRequest.of(0, limit);
        List<MemoryEntry> entries = outcome == null
                ? memoryRepository.findByWorkspaceIdOrderByCreatedAtDesc(workspaceId, page)
                : memoryRepository.findByWorkspaceIdAndOutcomeOrderByCreatedAtDesc(workspaceId, outcome, page);
        return entries.stream().map(MemoryEntryResponse::from).toList();
    }
}
