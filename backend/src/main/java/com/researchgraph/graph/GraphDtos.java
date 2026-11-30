package com.researchgraph.graph;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Request and response bodies for the map. In update requests a missing (null) field means "leave as is";
 * an empty string clears an optional text field.
 */
public final class GraphDtos {

    static final String HTTP_URL = "^$|^https?://\\S+$";
    static final String NOT_BLANK = "(?s).*\\S.*";
    static final String HEX_COLOR = "^#[0-9A-Fa-f]{6}$";

    private GraphDtos() {
    }

    // ---- nodes

    public record NodeCreateRequest(
            @NotNull NodeType type,
            @NotBlank @Size(max = 500) String title,
            @Size(max = 2000) @Pattern(regexp = HTTP_URL, message = "must start with http:// or https://") String url,
            @Size(max = 20_000) String summary,
            @Size(max = 500_000) String content,
            Map<String, Object> metadata,
            Double posX,
            Double posY,
            @Min(0) @Max(5) Integer importance,
            UUID topicId) {
    }

    public record NodeUpdateRequest(
            @Size(max = 500) @Pattern(regexp = NOT_BLANK, message = "must not be blank") String title,
            @Size(max = 2000) @Pattern(regexp = HTTP_URL, message = "must start with http:// or https://") String url,
            @Size(max = 20_000) String summary,
            @Size(max = 500_000) String content,
            Map<String, Object> metadata,
            Double posX,
            Double posY,
            @Min(0) @Max(5) Integer importance,
            UUID topicId,
            Boolean clearTopic) {
    }

    /** List and search view: no content, it can be large. */
    public record NodeSummary(
            UUID id, NodeType type, String title, String url, String summary, Map<String, Object> metadata,
            double posX, double posY, int importance, UUID topicId, List<UUID> tagIds,
            Instant createdAt, Instant updatedAt) {

        public static NodeSummary from(Node node) {
            return new NodeSummary(node.getId(), node.getType(), node.getTitle(), node.getUrl(), node.getSummary(),
                    node.getMetadata(), node.getPosX(), node.getPosY(), node.getImportance(), node.getTopicId(),
                    node.getTags().stream().map(Tag::getId).toList(), node.getCreatedAt(), node.getUpdatedAt());
        }
    }

    public record NodeDetail(
            UUID id, NodeType type, String title, String url, String summary, String content,
            Map<String, Object> metadata, double posX, double posY, int importance, UUID topicId,
            List<TagResponse> tags, List<NoteResponse> notes, Instant createdAt, Instant updatedAt) {

        static NodeDetail from(Node node, List<Note> notes) {
            return new NodeDetail(node.getId(), node.getType(), node.getTitle(), node.getUrl(), node.getSummary(),
                    node.getContent(), node.getMetadata(), node.getPosX(), node.getPosY(), node.getImportance(),
                    node.getTopicId(), node.getTags().stream().map(TagResponse::from).toList(),
                    notes.stream().map(NoteResponse::from).toList(), node.getCreatedAt(), node.getUpdatedAt());
        }
    }

    public record NodeTagsRequest(@NotNull @Size(max = 100) List<UUID> tagIds) {
    }

    // ---- import (Chrome extension)

    public record ImportItem(
            @NotBlank @Size(max = 2000) @Pattern(regexp = HTTP_URL, message = "must start with http:// or https://") String url,
            @NotBlank @Size(max = 500) String title,
            NodeType type,
            @Size(max = 20_000) String summary,
            Map<String, Object> metadata) {
    }

    public record ImportRequest(@NotNull @Size(min = 1, max = 200) List<@Valid @NotNull ImportItem> items, UUID topicId) {
    }

    public record ImportResponse(List<NodeSummary> created, List<String> skipped) {
    }

    // ---- edges

    public record EdgeCreateRequest(
            @NotNull UUID sourceId,
            @NotNull UUID targetId,
            @Size(max = 32) @Pattern(regexp = NOT_BLANK, message = "must not be blank") String type,
            @Size(max = 200) String label,
            @Size(max = 2000) String reason) {
    }

    public record EdgeUpdateRequest(
            @Size(max = 32) @Pattern(regexp = NOT_BLANK, message = "must not be blank") String type,
            @Size(max = 200) String label,
            @Size(max = 2000) String reason) {
    }

    public record EdgeResponse(
            UUID id, UUID sourceId, UUID targetId, String type, String label, String reason, EdgeStatus status,
            UUID createdByAgent, Instant createdAt, Instant updatedAt) {

        public static EdgeResponse from(Edge edge) {
            return new EdgeResponse(edge.getId(), edge.getSourceId(), edge.getTargetId(), edge.getType(),
                    edge.getLabel(), edge.getReason(), edge.getStatus(), edge.getCreatedByAgent(),
                    edge.getCreatedAt(), edge.getUpdatedAt());
        }
    }

    // ---- topics and tags

    public record TopicRequest(
            @NotBlank @Size(max = 200) String name,
            @Pattern(regexp = HEX_COLOR, message = "must look like #A1B2C3") String color) {
    }

    public record TopicUpdateRequest(
            @Size(max = 200) @Pattern(regexp = NOT_BLANK, message = "must not be blank") String name,
            @Pattern(regexp = HEX_COLOR, message = "must look like #A1B2C3") String color) {
    }

    public record TopicResponse(UUID id, String name, String color, Instant createdAt) {

        public static TopicResponse from(Topic topic) {
            return new TopicResponse(topic.getId(), topic.getName(), topic.getColor(), topic.getCreatedAt());
        }
    }

    public record TagRequest(
            @NotBlank @Size(max = 100) String name,
            @Pattern(regexp = HEX_COLOR, message = "must look like #A1B2C3") String color) {
    }

    public record TagResponse(UUID id, String name, String color) {

        public static TagResponse from(Tag tag) {
            return new TagResponse(tag.getId(), tag.getName(), tag.getColor());
        }
    }

    // ---- notes

    public record NoteRequest(
            NoteKind kind,
            @NotBlank @Size(max = 20_000) String body,
            @Size(max = 5000) String quote) {
    }

    public record NoteUpdateRequest(
            NoteKind kind,
            @Size(max = 20_000) @Pattern(regexp = NOT_BLANK, message = "must not be blank") String body,
            @Size(max = 5000) String quote) {
    }

    public record NoteResponse(
            UUID id, UUID nodeId, UUID authorId, NoteKind kind, String body, String quote,
            Instant createdAt, Instant updatedAt) {

        public static NoteResponse from(Note note) {
            return new NoteResponse(note.getId(), note.getNodeId(), note.getAuthorId(), note.getKind(),
                    note.getBody(), note.getQuote(), note.getCreatedAt(), note.getUpdatedAt());
        }
    }

    // ---- read-only map for share links

    public record MapSnapshot(List<NodeSummary> nodes, List<EdgeResponse> edges, List<TopicResponse> topics) {
    }
}
