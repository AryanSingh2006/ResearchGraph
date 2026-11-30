package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.EdgeCreateRequest;
import com.researchgraph.graph.GraphDtos.EdgeResponse;
import com.researchgraph.graph.GraphDtos.EdgeUpdateRequest;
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
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Links")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}/edges")
@RequiredArgsConstructor
public class EdgeController {

    private final EdgeService edgeService;

    @GetMapping
    public List<EdgeResponse> list(@PathVariable UUID workspaceId, @RequestParam(required = false) EdgeStatus status) {
        return edgeService.list(workspaceId, status);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public EdgeResponse create(@PathVariable UUID workspaceId, @Valid @RequestBody EdgeCreateRequest request) {
        return edgeService.create(workspaceId, request);
    }

    @PatchMapping("/{edgeId}")
    public EdgeResponse update(@PathVariable UUID workspaceId, @PathVariable UUID edgeId,
                               @Valid @RequestBody EdgeUpdateRequest request) {
        return edgeService.update(workspaceId, edgeId, request);
    }

    @PostMapping("/{edgeId}/accept")
    public EdgeResponse accept(@PathVariable UUID workspaceId, @PathVariable UUID edgeId) {
        return edgeService.accept(workspaceId, edgeId);
    }

    @PostMapping("/{edgeId}/reject")
    public EdgeResponse reject(@PathVariable UUID workspaceId, @PathVariable UUID edgeId) {
        return edgeService.reject(workspaceId, edgeId);
    }

    @DeleteMapping("/{edgeId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID workspaceId, @PathVariable UUID edgeId) {
        edgeService.delete(workspaceId, edgeId);
    }
}
