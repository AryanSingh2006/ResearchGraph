package com.researchgraph.memory;

import com.researchgraph.experiment.ErrorClass;
import com.researchgraph.memory.MemoryDtos.FixDetail;
import com.researchgraph.memory.MemoryDtos.FixResponse;
import com.researchgraph.memory.MemoryDtos.MemoryEntryResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Fix Library and memory")
@Validated
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class MemoryController {

    private final MemoryService memoryService;

    @Operation(summary = "The Fix Library, shared by all workspaces; fixes that worked most come first")
    @GetMapping("/fixes")
    public List<FixResponse> fixes(@RequestParam(required = false) ErrorClass errorClass) {
        return memoryService.fixes(errorClass);
    }

    @Operation(summary = "One fix and the runs in your workspaces that used it")
    @GetMapping("/fixes/{fixId}")
    public FixDetail fix(@PathVariable UUID fixId) {
        return memoryService.fix(fixId);
    }

    @Operation(summary = "What this workspace learned: successful runs, failures and fixes, newest first")
    @GetMapping("/workspaces/{workspaceId}/memory")
    public List<MemoryEntryResponse> memory(@PathVariable UUID workspaceId,
                                            @RequestParam(required = false) MemoryOutcome outcome,
                                            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit) {
        return memoryService.memory(workspaceId, outcome, limit);
    }
}
