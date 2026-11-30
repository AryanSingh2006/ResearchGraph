package com.researchgraph.graph;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.graph.GraphDtos.NoteRequest;
import com.researchgraph.graph.GraphDtos.NoteResponse;
import com.researchgraph.graph.GraphDtos.NoteUpdateRequest;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Notes, highlights and comments on a node. Note text is not copied into events, only that it changed. */
@Service
@RequiredArgsConstructor
public class NoteService {

    private final NoteRepository noteRepository;
    private final GraphLookup lookup;
    private final MapEventService events;

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public List<NoteResponse> list(UUID workspaceId, UUID nodeId) {
        lookup.node(workspaceId, nodeId);
        return noteRepository.findByNodeIdOrderByCreatedAtAsc(nodeId).stream().map(NoteResponse::from).toList();
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public NoteResponse create(UUID workspaceId, UUID nodeId, NoteRequest request) {
        lookup.node(workspaceId, nodeId);
        Note note = new Note();
        note.setWorkspaceId(workspaceId);
        note.setNodeId(nodeId);
        note.setAuthorId(CurrentUser.id());
        if (request.kind() != null) {
            note.setKind(request.kind());
        }
        note.setBody(request.body().trim());
        note.setQuote(NodeService.blankToNull(request.quote()));
        noteRepository.saveAndFlush(note);
        events.record(workspaceId, MapEventType.NOTE_CREATED, note.getId(),
                payload("nodeId", nodeId, "kind", note.getKind()));
        return NoteResponse.from(note);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public NoteResponse update(UUID workspaceId, UUID noteId, NoteUpdateRequest request) {
        Note note = lookup.note(workspaceId, noteId);
        Map<String, Object> changes = new LinkedHashMap<>();
        if (request.kind() != null) {
            note.setKind(request.kind());
            changes.put("kind", note.getKind());
        }
        if (request.body() != null) {
            note.setBody(request.body().trim());
            changes.put("bodyChanged", true);
        }
        if (request.quote() != null) {
            note.setQuote(NodeService.blankToNull(request.quote()));
            changes.put("quoteChanged", true);
        }
        noteRepository.saveAndFlush(note);
        if (!changes.isEmpty()) {
            changes.put("nodeId", note.getNodeId());
            events.record(workspaceId, MapEventType.NOTE_UPDATED, noteId, changes);
        }
        return NoteResponse.from(note);
    }

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public void delete(UUID workspaceId, UUID noteId) {
        Note note = lookup.note(workspaceId, noteId);
        noteRepository.delete(note);
        events.record(workspaceId, MapEventType.NOTE_DELETED, noteId, payload("nodeId", note.getNodeId()));
    }
}
