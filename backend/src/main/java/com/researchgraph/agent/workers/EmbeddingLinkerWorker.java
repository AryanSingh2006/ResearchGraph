package com.researchgraph.agent.workers;

import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.timeline.MapEventService;
import java.util.List;
import java.util.Optional;
import java.util.function.BiFunction;
import org.springframework.stereotype.Component;

/** Linker strategy "embedding": links nodes whose text vectors point the same way. */
@Component
public class EmbeddingLinkerWorker extends LinkerWorker {

    public EmbeddingLinkerWorker(NodeRepository nodes, EdgeRepository edges, MapEventService events) {
        super(nodes, edges, events);
    }

    @Override
    public String strategy() {
        return "embedding";
    }

    @Override
    protected BiFunction<NodeText, NodeText, Optional<Suggestion>> comparer(List<NodeText> nodes) {
        return EmbeddingSimilarity.comparer(nodes);
    }
}
