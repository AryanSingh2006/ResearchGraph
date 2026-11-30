package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.workers.LinkCandidates.NodeText;
import com.researchgraph.agent.workers.LinkCandidates.Suggestion;
import com.researchgraph.graph.EdgeRepository;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.timeline.MapEventService;
import java.util.List;
import java.util.Optional;
import java.util.function.BiFunction;
import org.springframework.stereotype.Component;

/** Linker strategy "keyword": citations (one node names another) plus shared keywords. No LLM at all. */
@Component
public class KeywordLinkerWorker extends LinkerWorker {

    public KeywordLinkerWorker(NodeRepository nodes, EdgeRepository edges, MapEventService events, AgentTx tx) {
        super(nodes, edges, events, tx);
    }

    @Override
    public String strategy() {
        return "keyword";
    }

    @Override
    protected BiFunction<NodeText, NodeText, Optional<Suggestion>> comparer(List<Node> nodes) {
        return KeywordSimilarity::compare;
    }
}
