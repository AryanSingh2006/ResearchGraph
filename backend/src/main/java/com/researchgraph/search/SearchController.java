package com.researchgraph.search;

import com.researchgraph.search.SearchService.SearchResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Search")
@RestController
@RequiredArgsConstructor
public class SearchController {

    private final SearchService searchService;

    @Operation(summary = "Search nodes, notes, tags and topics. Each note hit has nodeId to jump to its node.")
    @GetMapping("/api/v1/workspaces/{workspaceId}/search")
    public SearchResponse search(@PathVariable UUID workspaceId,
                                 @RequestParam @NotBlank @Size(max = 200) String q,
                                 @RequestParam(defaultValue = "20") @Min(1) @Max(50) int limit) {
        return searchService.search(workspaceId, q, limit);
    }
}
