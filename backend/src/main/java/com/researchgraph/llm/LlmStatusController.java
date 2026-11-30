package com.researchgraph.llm;

import com.researchgraph.llm.LlmClient.LlmStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@Slf4j
@Tag(name = "LLM")
@RestController
@RequiredArgsConstructor
public class LlmStatusController {

    private final LlmClient llmClient;

    @Operation(summary = "Which model is used, is it reachable, and which models still need to be pulled")
    @GetMapping("/api/v1/llm/status")
    public LlmStatus status() {
        return llmClient.status();
    }

    /** The app starts without a model (map, search and sharing still work); it only warns. */
    @EventListener(ApplicationReadyEvent.class)
    public void checkOnStartup() {
        LlmStatus status = llmClient.status();
        if (!status.reachable() || !status.missingModels().isEmpty()) {
            log.warn("Language model not ready ({}): {}", status.provider(), status.hint());
        } else {
            log.info("Language model ready: {} {} + {}", status.provider(), status.chatModel(), status.embedModel());
        }
    }
}
