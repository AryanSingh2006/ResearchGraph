package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.MapSnapshot;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Map")
@RestController
@RequiredArgsConstructor
public class MapController {

    private final MapSnapshotService mapSnapshotService;

    /** Nodes (without content), accepted and suggested links, and topics: what the canvas needs in one call. */
    @GetMapping("/api/v1/workspaces/{workspaceId}/map")
    public MapSnapshot map(@PathVariable UUID workspaceId) {
        return mapSnapshotService.forMember(workspaceId);
    }
}
