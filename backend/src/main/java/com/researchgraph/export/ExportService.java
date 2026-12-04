package com.researchgraph.export;

import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.experiment.ExperimentDtos.ExperimentResponse;
import com.researchgraph.experiment.ExperimentDtos.ExperimentSummary;
import com.researchgraph.experiment.ExperimentDtos.RunSummary;
import com.researchgraph.experiment.ExperimentService;
import com.researchgraph.graph.Edge;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.EdgeStatus;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.graph.Note;
import com.researchgraph.graph.NoteKind;
import com.researchgraph.graph.NoteRepository;
import com.researchgraph.graph.Tag;
import com.researchgraph.graph.TagRepository;
import com.researchgraph.graph.Topic;
import com.researchgraph.graph.TopicRepository;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceResponse;
import com.researchgraph.workspace.WorkspaceService;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Exports a workspace: its links, notes and relationships as a document (Markdown or PDF), or everything as JSON.
 * Node content can be very long, so it is only in the JSON file.
 */
@Service
@RequiredArgsConstructor
public class ExportService {

    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH)
            .withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm 'UTC'", Locale.ENGLISH)
            .withZone(ZoneOffset.UTC);

    private final WorkspaceService workspaceService;
    private final ExperimentService experimentService;
    private final NodeRepository nodeRepository;
    private final EdgeRepository edgeRepository;
    private final TopicRepository topicRepository;
    private final TagRepository tagRepository;
    private final NoteRepository noteRepository;
    private final UserRepository userRepository;

    /** What the controller sends back: the file name (without extension) and the data. */
    public record Export(String baseName, ExportDocument document, Map<String, Object> json) {
    }

    @PreAuthorize("@workspaceAccess.canView(#workspaceId)")
    @Transactional(readOnly = true)
    public Export export(UUID workspaceId, boolean asJson) {
        Instant now = Instant.now();
        Data data = load(workspaceId);
        String baseName = fileName(data.workspace().name()) + "-" + now.atZone(ZoneOffset.UTC).toLocalDate();
        return asJson
                ? new Export(baseName, null, json(data, now))
                : new Export(baseName, document(data, now), null);
    }

    private record Data(WorkspaceResponse workspace, List<Topic> topics, List<Tag> tags, List<Node> nodes,
                        Map<UUID, List<Note>> notes, List<Edge> edges, List<ExperimentResponse> experiments,
                        Map<UUID, String> authors) {
    }

    private Data load(UUID workspaceId) {
        WorkspaceResponse workspace = workspaceService.get(workspaceId);
        List<Topic> topics = topicRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Topic::getName, String.CASE_INSENSITIVE_ORDER)).toList();
        List<Tag> tags = tagRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparing(Tag::getName, String.CASE_INSENSITIVE_ORDER)).toList();
        List<Node> nodes = nodeRepository.findByWorkspaceId(workspaceId).stream()
                .sorted(Comparator.comparingInt(Node::getImportance).reversed()
                        .thenComparing(Node::getTitle, String.CASE_INSENSITIVE_ORDER))
                .toList();
        List<Note> allNotes = noteRepository.findByWorkspaceIdOrderByCreatedAtAsc(workspaceId);
        Map<UUID, List<Note>> notes = allNotes.stream().collect(Collectors.groupingBy(Note::getNodeId));
        List<Edge> edges = edgeRepository.findByWorkspaceId(workspaceId).stream()
                .filter(e -> e.getStatus() != EdgeStatus.REJECTED).toList();
        List<ExperimentResponse> experiments = experimentService.list(workspaceId).stream()
                .sorted(Comparator.comparing(ExperimentSummary::createdAt))
                .map(x -> experimentService.get(workspaceId, x.id())).toList();
        Set<UUID> authorIds = allNotes.stream().map(Note::getAuthorId).filter(Objects::nonNull).collect(Collectors.toSet());
        Map<UUID, String> authors = userRepository.findAllById(authorIds).stream()
                .collect(Collectors.toMap(User::getId, User::getDisplayName));
        return new Data(workspace, topics, tags, nodes, notes, edges, experiments, authors);
    }

    // ---- document (Markdown and PDF)

    ExportDocument document(Data data, Instant now) {
        Map<UUID, Node> byId = data.nodes().stream().collect(Collectors.toMap(Node::getId, Function.identity()));
        List<Edge> accepted = data.edges().stream().filter(e -> e.getStatus() == EdgeStatus.ACCEPTED).toList();
        ExportDocument doc = new ExportDocument()
                .heading(1, data.workspace().name())
                .paragraph(data.workspace().description())
                .small("Exported " + STAMP.format(now) + ". " + count(data.nodes().size(), "node") + ", "
                        + count(accepted.size(), "link") + ", " + count(data.topics().size(), "topic") + ", "
                        + count(data.experiments().size(), "experiment") + ".");

        for (Topic topic : data.topics()) {
            List<Node> members = data.nodes().stream().filter(n -> topic.getId().equals(n.getTopicId())).toList();
            doc.heading(2, "Topic: " + topic.getName());
            if (members.isEmpty()) {
                doc.small("No nodes in this topic.");
            }
            members.forEach(node -> node(doc, node, data, accepted, byId));
        }
        List<Node> loose = data.nodes().stream().filter(n -> n.getTopicId() == null).toList();
        if (!loose.isEmpty()) {
            doc.heading(2, data.topics().isEmpty() ? "Nodes" : "Not in a topic");
            loose.forEach(node -> node(doc, node, data, accepted, byId));
        }
        if (data.nodes().isEmpty()) {
            doc.paragraph("The map is empty.");
        }

        if (!accepted.isEmpty()) {
            doc.heading(2, "Relationships");
            doc.table(List.of("From", "Link", "To", "Why"), accepted.stream()
                    .map(e -> List.of(title(byId, e.getSourceId()), linkName(e), title(byId, e.getTargetId()),
                            e.getReason() == null ? "" : e.getReason()))
                    .toList());
        }

        if (!data.experiments().isEmpty()) {
            doc.heading(2, "Experiments");
            data.experiments().forEach(x -> experiment(doc, x, byId));
        }
        return doc;
    }

    private void node(ExportDocument doc, Node node, Data data, List<Edge> accepted, Map<UUID, Node> byId) {
        doc.heading(3, node.getTitle());
        doc.bullet(0, "Type: " + label(node.getType().name()));
        if (node.getUrl() != null) {
            doc.link(0, "Link:", node.getUrl());
        }
        if (!node.getTags().isEmpty()) {
            doc.bullet(0, "Tags: " + node.getTags().stream().map(Tag::getName).sorted(String.CASE_INSENSITIVE_ORDER)
                    .collect(Collectors.joining(", ")));
        }
        if (node.getImportance() > 0) {
            doc.bullet(0, "Importance: " + node.getImportance() + " of 5");
        }
        doc.paragraph(node.getSummary());

        List<String> links = new ArrayList<>();
        for (Edge e : accepted) {
            if (e.getSourceId().equals(node.getId())) {
                links.add(linkName(e) + " -> " + title(byId, e.getTargetId()));
            } else if (e.getTargetId().equals(node.getId())) {
                links.add(title(byId, e.getSourceId()) + " -> " + linkName(e) + " (this)");
            }
        }
        if (!links.isEmpty()) {
            doc.heading(4, "Links");
            links.forEach(l -> doc.bullet(0, l));
        }

        List<Note> notes = data.notes().getOrDefault(node.getId(), List.of());
        if (!notes.isEmpty()) {
            doc.heading(4, "Notes");
            for (Note note : notes) {
                String who = note.getAuthorId() == null ? null : data.authors().get(note.getAuthorId());
                String by = label(note.getKind().name()) + (who == null ? "" : " by " + who)
                        + ", " + DAY.format(note.getCreatedAt());
                if (note.getKind() == NoteKind.HIGHLIGHT && note.getQuote() != null) {
                    doc.quote(note.getQuote());
                }
                doc.bullet(0, by + ": " + note.getBody());
            }
        }
    }

    private void experiment(ExportDocument doc, ExperimentResponse x, Map<UUID, Node> byId) {
        doc.heading(3, x.title());
        if (x.question() != null) {
            doc.bullet(0, "Question: " + x.question());
        }
        if (x.sourceNodeId() != null && byId.containsKey(x.sourceNodeId())) {
            doc.bullet(0, "From: " + byId.get(x.sourceNodeId()).getTitle());
        }
        if (x.template() != null) {
            doc.bullet(0, "Template: " + x.template());
        }
        List<RunSummary> runs = x.runs() == null ? List.of() : x.runs();
        doc.bullet(0, count(runs.size(), "run") + (runs.isEmpty() ? ""
                : ", last one " + label(runs.get(runs.size() - 1).status().name()).toLowerCase(Locale.ROOT)));

        Map<String, Object> card = x.card() == null ? Map.of() : x.card();
        Object verdict = card.get("verdict");
        if (verdict != null) {
            doc.bullet(0, "Verdict: " + label(verdict.toString()));
        } else if ("NO_SUCCESSFUL_RUN".equals(card.get("status"))) {
            doc.bullet(0, "Verdict: no successful run yet");
        }
        if (card.get("params") instanceof Map<?, ?> params && !params.isEmpty()) {
            doc.bullet(0, "Parameters: " + params.entrySet().stream()
                    .map(p -> p.getKey() + " = " + p.getValue()).collect(Collectors.joining(", ")));
        }
        if (card.get("metrics") instanceof List<?> rows && !rows.isEmpty()) {
            doc.table(List.of("Metric", "Reported", "Obtained", "Difference"), rows.stream()
                    .filter(Map.class::isInstance).map(r -> (Map<?, ?>) r)
                    .map(r -> List.of(String.valueOf(r.get("metric")), number(r.get("reported")),
                            number(r.get("obtained")), number(r.get("difference"))))
                    .toList());
        } else if (card.get("obtained") instanceof Map<?, ?> obtained && !obtained.isEmpty()) {
            doc.table(List.of("Metric", "Obtained"), obtained.entrySet().stream()
                    .map(m -> List.of(String.valueOf(m.getKey()), number(m.getValue()))).toList());
        }
        if (card.get("explanation") != null) {
            doc.paragraph(card.get("explanation").toString());
        }
    }

    // ---- JSON (everything, for keeping or for other tools)

    Map<String, Object> json(Data data, Instant now) {
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("format", "researchgraph-export/1");
        root.put("exportedAt", now);
        WorkspaceResponse w = data.workspace();
        root.put("workspace", ordered("id", w.id(), "name", w.name(), "description", w.description(),
                "createdAt", w.createdAt()));
        root.put("topics", data.topics().stream().map(t -> ordered("id", t.getId(), "name", t.getName(),
                "color", t.getColor())).toList());
        root.put("tags", data.tags().stream().map(t -> ordered("id", t.getId(), "name", t.getName(),
                "color", t.getColor())).toList());
        root.put("nodes", data.nodes().stream().map(n -> ordered(
                "id", n.getId(), "type", n.getType(), "title", n.getTitle(), "url", n.getUrl(),
                "summary", n.getSummary(), "content", n.getContent(), "metadata", n.getMetadata(),
                "importance", n.getImportance(), "topicId", n.getTopicId(),
                "tagIds", n.getTags().stream().map(Tag::getId).toList(),
                "position", ordered("x", n.getPosX(), "y", n.getPosY()),
                "notes", data.notes().getOrDefault(n.getId(), List.of()).stream().map(note -> ordered(
                        "id", note.getId(), "kind", note.getKind(), "body", note.getBody(), "quote", note.getQuote(),
                        "author", note.getAuthorId() == null ? null : data.authors().get(note.getAuthorId()),
                        "createdAt", note.getCreatedAt())).toList(),
                "createdAt", n.getCreatedAt(), "updatedAt", n.getUpdatedAt())).toList());
        root.put("edges", data.edges().stream().map(e -> ordered(
                "id", e.getId(), "sourceId", e.getSourceId(), "targetId", e.getTargetId(), "type", e.getType(),
                "label", e.getLabel(), "reason", e.getReason(), "status", e.getStatus(),
                "createdAt", e.getCreatedAt())).toList());
        root.put("experiments", data.experiments().stream().map(x -> ordered(
                "id", x.id(), "title", x.title(), "question", x.question(), "sourceNodeId", x.sourceNodeId(),
                "template", x.template(), "params", x.params(), "reportedMetrics", x.reportedMetrics(),
                "runs", x.runs() == null ? List.of() : x.runs().stream().map(r -> ordered(
                        "id", r.id(), "attempt", r.attempt(), "status", r.status(), "params", r.params(),
                        "metrics", r.metrics(), "errorClass", r.errorClass(), "createdAt", r.createdAt(),
                        "finishedAt", r.finishedAt())).toList(),
                "card", x.card(), "createdAt", x.createdAt())).toList());
        return root;
    }

    // ---- small helpers

    private static Map<String, Object> ordered(Object... keysAndValues) {
        Map<String, Object> map = new LinkedHashMap<>();
        for (int i = 0; i < keysAndValues.length; i += 2) {
            map.put((String) keysAndValues[i], keysAndValues[i + 1]);
        }
        return map;
    }

    private static String title(Map<UUID, Node> byId, UUID id) {
        Node node = byId.get(id);
        return node == null ? "(removed node)" : node.getTitle();
    }

    private static String linkName(Edge e) {
        return e.getLabel() != null ? e.getLabel() : e.getType().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    /** RESULT -> Result, NOT_REPRODUCED -> Not reproduced. */
    static String label(String value) {
        String words = value.toLowerCase(Locale.ROOT).replace('_', ' ');
        return words.isEmpty() ? words : Character.toUpperCase(words.charAt(0)) + words.substring(1);
    }

    private static String count(int n, String word) {
        return n + " " + word + (n == 1 ? "" : "s");
    }

    private static String number(Object value) {
        if (value instanceof Number n) {
            double d = n.doubleValue();
            return d == Math.rint(d) && Math.abs(d) < 1e15 ? String.valueOf((long) d) : String.format(Locale.ROOT, "%.4g", d);
        }
        return value == null ? "" : value.toString();
    }

    static String fileName(String name) {
        String slug = name.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");
        return slug.isEmpty() ? "workspace" : slug.length() > 60 ? slug.substring(0, 60) : slug;
    }
}
