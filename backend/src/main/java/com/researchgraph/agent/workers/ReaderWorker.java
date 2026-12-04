package com.researchgraph.agent.workers;

import static com.researchgraph.timeline.MapEventService.payload;

import com.researchgraph.agent.Agent;
import com.researchgraph.agent.AgentAction;
import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentTx;
import com.researchgraph.agent.AgentWorker;
import com.researchgraph.fetch.SafeFetcher;
import com.researchgraph.fetch.SafeFetcher.FetchException;
import com.researchgraph.fetch.SafeFetcher.Fetched;
import com.researchgraph.graph.Node;
import com.researchgraph.graph.NodeRepository;
import com.researchgraph.llm.LlmClient;
import com.researchgraph.llm.Prompts;
import com.researchgraph.timeline.MapEventService;
import com.researchgraph.timeline.MapEventType;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * Reader: for each node, fetch the link if the node has no text yet (web page or PDF), then summarise with the LLM.
 * When the text has an abstract (from the page's markup or found in the text), only the abstract is summarised:
 * one call, and it is what the authors say matters. Otherwise the reference list and other back matter are cut
 * off and long texts are read in chunks: each chunk gets short notes, the notes are merged into one summary.
 * It never overwrites a summary someone already wrote unless the task says "overwrite": true.
 */
@Component
@RequiredArgsConstructor
public class ReaderWorker implements AgentWorker {

    static final int MAX_CONTENT_CHARS = 200_000;
    static final int SUMMARY_TOKENS = 350;
    static final int NOTES_TOKENS = 200;
    static final String ABSTRACT_KEY = "abstract";

    private final NodeRepository nodeRepository;
    private final MapEventService events;
    private final LlmClient llm;
    private final SafeFetcher fetcher;
    private final AgentTx tx;
    private final WorkerProperties properties;

    @Override
    public AgentRole role() {
        return AgentRole.READER;
    }

    @Override
    public WorkResult work(AgentAction action, Agent agent) {
        boolean overwrite = Payloads.flag(action, "overwrite");
        List<Map<String, Object>> summarised = new ArrayList<>();
        List<Map<String, Object>> skipped = new ArrayList<>();
        for (UUID nodeId : Payloads.nodeIds(action)) {
            Node node = nodeRepository.findByIdAndWorkspaceId(nodeId, action.getWorkspaceId()).orElse(null);
            if (node == null) {
                skipped.add(payload("nodeId", nodeId, "reason", "The node no longer exists"));
                continue;
            }
            if (node.getSummary() != null && !overwrite) {
                skipped.add(payload("nodeId", nodeId, "reason", "It already has a summary"));
                continue;
            }
            String text = node.getContent();
            Fetched fetched = null;
            if (text == null && node.getUrl() != null) {
                try {
                    fetched = fetcher.fetch(node.getUrl());
                    text = fetched.text();
                } catch (FetchException e) {
                    skipped.add(payload("nodeId", nodeId, "reason", "Could not read the link: " + e.getMessage()));
                    continue;
                }
            }
            if (text == null || text.isBlank()) {
                skipped.add(payload("nodeId", nodeId, "reason", "There is no text to summarise yet"));
                continue;
            }

            long started = System.nanoTime();
            String pageAbstract = fetched == null ? null : PaperText.usableAbstract(fetched.abstractText());
            String abstractText = firstNonNull(pageAbstract, storedAbstract(node), PaperText.abstractOf(text));
            List<String> chunks = abstractText != null ? List.of(abstractText) : TextMaths.chunks(
                    PaperText.withoutBackMatter(text), properties.readerChunkChars(), properties.readerMaxChunks());
            String summary = abstractText != null
                    ? clean(llm.generate(Prompts.SUMMARY_SYSTEM, Prompts.abstractSummary(node.getTitle(), abstractText),
                            SUMMARY_TOKENS))
                    : summarise(node.getTitle(), chunks);
            double seconds = Math.round((System.nanoTime() - started) / 1e8) / 10.0;
            if (summary.isBlank()) {
                skipped.add(payload("nodeId", nodeId, "reason", "The model returned an empty summary"));
                continue;
            }
            if (save(action, agent, nodeId, summary, fetched, pageAbstract, overwrite)) {
                summarised.add(payload("nodeId", nodeId, "seconds", seconds, "chunks", chunks.size(),
                        "fetched", fetched != null, "fromAbstract", abstractText != null));
            } else {
                skipped.add(payload("nodeId", nodeId, "reason", "Someone wrote a summary while it was being read"));
            }
        }
        Map<String, Object> result = payload("summarised", summarised, "skipped", skipped);
        // nothing summarised (no text, link unreadable...) says nothing about the Reader's quality: no reward
        return summarised.isEmpty() ? WorkResult.failedNoReward(result) : WorkResult.ok(result);
    }

    private String summarise(String title, List<String> chunks) {
        if (chunks.size() == 1) {
            return clean(llm.generate(Prompts.SUMMARY_SYSTEM, Prompts.summary(title, chunks.get(0)), SUMMARY_TOKENS));
        }
        List<String> notes = new ArrayList<>();
        for (int i = 0; i < chunks.size(); i++) {
            notes.add(clean(llm.generate(Prompts.SUMMARY_SYSTEM,
                    Prompts.chunkNotes(title, i + 1, chunks.size(), chunks.get(i)), NOTES_TOKENS)));
        }
        return clean(llm.generate(Prompts.SUMMARY_SYSTEM, Prompts.combine(title, notes), SUMMARY_TOKENS));
    }

    /** An abstract kept from an earlier fetch, so summarising again does not need the page. */
    private static String storedAbstract(Node node) {
        return node.getMetadata() != null && node.getMetadata().get(ABSTRACT_KEY) instanceof String stored
                ? PaperText.usableAbstract(stored) : null;
    }

    @SafeVarargs
    private static <T> T firstNonNull(T... values) {
        for (T value : values) {
            if (value != null) {
                return value;
            }
        }
        return null;
    }

    /** Re-reads the node and writes only what the Reader produced, so edits made meanwhile are kept. */
    private boolean save(AgentAction action, Agent agent, UUID nodeId, String summary, Fetched fetched,
                         String pageAbstract, boolean overwrite) {
        return tx.write(() -> {
            Node fresh = nodeRepository.findById(nodeId).orElse(null);
            if (fresh == null || (fresh.getSummary() != null && !overwrite)) {
                return false;
            }
            boolean storeText = fetched != null && fresh.getContent() == null;
            if (storeText) {
                String text = fetched.text();
                fresh.setContent(text.length() > MAX_CONTENT_CHARS ? text.substring(0, MAX_CONTENT_CHARS) : text);
                Map<String, Object> metadata = new HashMap<>(fresh.getMetadata());
                metadata.put("fetched", payload("url", fetched.url(), "title", fetched.title(),
                        "contentType", fetched.contentType(), "at", Instant.now().toString()));
                if (pageAbstract != null) {
                    metadata.put(ABSTRACT_KEY, pageAbstract);
                }
                fresh.setMetadata(metadata);
            }
            fresh.setSummary(summary);
            // the text the embedding described has changed
            fresh.setEmbedding(null);
            fresh.setEmbeddingModel(null);
            nodeRepository.save(fresh);
            events.recordByAgent(action.getWorkspaceId(), MapEventType.NODE_UPDATED, nodeId,
                    payload("summary", summary, "source", "agent", "contentFetched", storeText), agent.getId());
            return true;
        });
    }

    private static String clean(String answer) {
        return TextMaths.cleanSentence(answer, 2000);
    }
}
