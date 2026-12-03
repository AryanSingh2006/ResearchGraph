package com.researchgraph.experiment;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.researchgraph.experiment.ExperimentDtos.ExperimentCreateRequest;
import com.researchgraph.experiment.ExperimentDtos.ExperimentResponse;
import com.researchgraph.graph.GraphDtos.NodeCreateRequest;
import com.researchgraph.graph.GraphDtos.NodeSummary;
import com.researchgraph.graph.NodeService;
import com.researchgraph.graph.NodeType;
import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.ClassPathResource;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Loads the demo sample (samples/dropout-two-moons/sample.json): its nodes, then its experiment. */
@Service
@RequiredArgsConstructor
public class SampleService {

    public static final String DROPOUT_TWO_MOONS = "samples/dropout-two-moons/sample.json";

    public record SampleLoaded(List<UUID> nodeIds, ExperimentResponse experiment) {
    }

    private final NodeService nodeService;
    private final ExperimentService experimentService;
    private final ObjectMapper objectMapper;

    @PreAuthorize("@workspaceAccess.canEdit(#workspaceId)")
    @Transactional
    public SampleLoaded loadDropoutTwoMoons(UUID workspaceId) {
        JsonNode sample = read(DROPOUT_TWO_MOONS);
        Map<String, UUID> ids = new LinkedHashMap<>();
        double x = 0;
        for (JsonNode node : sample.get("nodes")) {
            NodeSummary created = nodeService.create(workspaceId, new NodeCreateRequest(
                    NodeType.valueOf(node.get("type").asText()), node.get("title").asText(),
                    node.hasNonNull("url") ? node.get("url").asText() : null, null,
                    node.path("content").asText(null), Map.of("sample", "dropout-two-moons"), x, 0.0, null, null));
            ids.put(node.get("key").asText(), created.id());
            x += 240;
        }
        JsonNode spec = sample.get("experiment");
        ExperimentResponse experiment = experimentService.create(workspaceId, new ExperimentCreateRequest(
                spec.get("title").asText(), spec.get("question").asText(), ids.get(spec.get("sourceKey").asText()),
                spec.get("template").asText(), null, toMap(spec.get("params")), toMap(spec.get("reportedMetrics"))));
        return new SampleLoaded(List.copyOf(ids.values()), experiment);
    }

    private Map<String, Object> toMap(JsonNode node) {
        return objectMapper.convertValue(node, new com.fasterxml.jackson.core.type.TypeReference<>() {
        });
    }

    private JsonNode read(String path) {
        try (InputStream in = new ClassPathResource(path).getInputStream()) {
            return objectMapper.readTree(in);
        } catch (IOException e) {
            throw new IllegalStateException("Missing sample " + path, e);
        }
    }
}
