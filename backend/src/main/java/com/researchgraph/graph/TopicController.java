package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.TopicRequest;
import com.researchgraph.graph.GraphDtos.TopicResponse;
import com.researchgraph.graph.GraphDtos.TopicUpdateRequest;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Topics")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}/topics")
@RequiredArgsConstructor
public class TopicController {

    private final TopicService topicService;

    @GetMapping
    public List<TopicResponse> list(@PathVariable UUID workspaceId) {
        return topicService.list(workspaceId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public TopicResponse create(@PathVariable UUID workspaceId, @Valid @RequestBody TopicRequest request) {
        return topicService.create(workspaceId, request);
    }

    @PatchMapping("/{topicId}")
    public TopicResponse update(@PathVariable UUID workspaceId, @PathVariable UUID topicId,
                                @Valid @RequestBody TopicUpdateRequest request) {
        return topicService.update(workspaceId, topicId, request);
    }

    @DeleteMapping("/{topicId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID workspaceId, @PathVariable UUID topicId) {
        topicService.delete(workspaceId, topicId);
    }
}
