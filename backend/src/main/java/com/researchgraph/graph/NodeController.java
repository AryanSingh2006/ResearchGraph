package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.ImportRequest;
import com.researchgraph.graph.GraphDtos.ImportResponse;
import com.researchgraph.graph.GraphDtos.NodeCreateRequest;
import com.researchgraph.graph.GraphDtos.NodeDetail;
import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.GraphDtos.NodeTagsRequest;
import com.researchgraph.graph.GraphDtos.NodeUpdateRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Nodes")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}")
@RequiredArgsConstructor
public class NodeController {

    private final NodeService nodeService;

    @GetMapping("/nodes")
    public List<NodeSummary> list(@PathVariable UUID workspaceId,
                                  @RequestParam(required = false) NodeType type,
                                  @RequestParam(required = false) UUID topicId,
                                  @RequestParam(required = false) UUID tagId) {
        return nodeService.list(workspaceId, type, topicId, tagId);
    }

    @PostMapping("/nodes")
    @ResponseStatus(HttpStatus.CREATED)
    public NodeSummary create(@PathVariable UUID workspaceId, @Valid @RequestBody NodeCreateRequest request) {
        return nodeService.create(workspaceId, request);
    }

    @GetMapping("/nodes/{nodeId}")
    public NodeDetail get(@PathVariable UUID workspaceId, @PathVariable UUID nodeId) {
        return nodeService.get(workspaceId, nodeId);
    }

    @Operation(summary = "Change only the fields you send. Send \"\" to clear url, summary or content.")
    @PatchMapping("/nodes/{nodeId}")
    public NodeSummary update(@PathVariable UUID workspaceId, @PathVariable UUID nodeId,
                              @Valid @RequestBody NodeUpdateRequest request) {
        return nodeService.update(workspaceId, nodeId, request);
    }

    @DeleteMapping("/nodes/{nodeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID workspaceId, @PathVariable UUID nodeId) {
        nodeService.delete(workspaceId, nodeId);
    }

    @Operation(summary = "Replace the node's tags with exactly this list")
    @PutMapping("/nodes/{nodeId}/tags")
    public NodeSummary setTags(@PathVariable UUID workspaceId, @PathVariable UUID nodeId,
                               @Valid @RequestBody NodeTagsRequest request) {
        return nodeService.setTags(workspaceId, nodeId, request.tagIds());
    }

    @Operation(summary = "Bulk add pages, e.g. all open tabs from the Chrome extension. Known URLs are skipped.")
    @PostMapping("/import")
    public ImportResponse importItems(@PathVariable UUID workspaceId, @Valid @RequestBody ImportRequest request) {
        return nodeService.importItems(workspaceId, request);
    }
}
