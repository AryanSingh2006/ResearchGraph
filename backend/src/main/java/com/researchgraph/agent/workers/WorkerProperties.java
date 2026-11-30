package com.researchgraph.agent.workers;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** researchgraph.workers.*: tuning for the LLM-backed agents. Similarity cut-offs depend on the embedding model. */
@Validated
@ConfigurationProperties("researchgraph.workers")
public record WorkerProperties(
        /* Reader: long texts are cut into chunks of this many characters */
        @Min(500) int readerChunkChars,
        /* Reader: only the first chunks are read (title, abstract, first sections) to keep CPU time sane */
        @Min(1) int readerMaxChunks,
        /* Librarian: groups are merged while their average cosine similarity is at least this */
        @DecimalMin("0") @DecimalMax("1") double clusterSimilarity,
        /* Embedding Linker: pairs at least this similar are suggested */
        @DecimalMin("0") @DecimalMax("1") double linkSimilarity,
        /* Embedding Linker: ask the LLM for a one-sentence reason per suggestion */
        boolean llmLinkReasons,
        /* Critic: a metric counts as reproduced when within this relative difference */
        @DecimalMin("0") @DecimalMax("1") double criticTolerance) {
}
