package com.researchgraph.graph;

import com.researchgraph.graph.GraphDtos.NoteRequest;
import com.researchgraph.graph.GraphDtos.NoteResponse;
import com.researchgraph.graph.GraphDtos.NoteUpdateRequest;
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

@Tag(name = "Notes")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}")
@RequiredArgsConstructor
public class NoteController {

    private final NoteService noteService;

    @GetMapping("/nodes/{nodeId}/notes")
    public List<NoteResponse> list(@PathVariable UUID workspaceId, @PathVariable UUID nodeId) {
        return noteService.list(workspaceId, nodeId);
    }

    @PostMapping("/nodes/{nodeId}/notes")
    @ResponseStatus(HttpStatus.CREATED)
    public NoteResponse create(@PathVariable UUID workspaceId, @PathVariable UUID nodeId,
                               @Valid @RequestBody NoteRequest request) {
        return noteService.create(workspaceId, nodeId, request);
    }

    @PatchMapping("/notes/{noteId}")
    public NoteResponse update(@PathVariable UUID workspaceId, @PathVariable UUID noteId,
                               @Valid @RequestBody NoteUpdateRequest request) {
        return noteService.update(workspaceId, noteId, request);
    }

    @DeleteMapping("/notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID workspaceId, @PathVariable UUID noteId) {
        noteService.delete(workspaceId, noteId);
    }
}
