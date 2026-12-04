package com.researchgraph.export;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.researchgraph.support.ApiTestBase;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class ExportControllerTest extends ApiTestBase {

    private static final String EXPORT = "/api/v1/workspaces/{id}/export?format={format}";

    private TestUser owner;
    private UUID workspaceId;
    private UUID paper;
    private UUID question;

    @BeforeEach
    void setUp() throws Exception {
        owner = register();
        workspaceId = createWorkspace(owner);
        UUID topic = createId(owner, Map.of("name", "Regularisation"), "/api/v1/workspaces/{id}/topics", workspaceId);
        paper = createNode(owner, workspaceId, Map.of("type", "PAPER", "title", "Dropout paper",
                "url", "https://example.com/dropout", "summary", "Dropout reduces overfitting.",
                "content", "Full text of the paper", "topicId", topic.toString(), "importance", 4));
        question = createNode(owner, workspaceId, Map.of("type", "QUESTION", "title", "Does dropout help small nets?"));
        UUID tag = createId(owner, Map.of("name", "must-read"), "/api/v1/workspaces/{id}/tags", workspaceId);
        send(put("/api/v1/workspaces/{id}/nodes/{n}/tags", workspaceId, paper), owner, Map.of("tagIds", List.of(tag)))
                .andExpect(status().isOk());
        createId(owner, Map.of("kind", "HIGHLIGHT", "body", "Check the rate", "quote", "We used p = 0.5"),
                "/api/v1/workspaces/{id}/nodes/{n}/notes", workspaceId, paper);
        postAs(owner, Map.of("sourceId", paper, "targetId", question, "type", "QUESTION_ANSWER",
                "label", "answers"), "/api/v1/workspaces/{id}/edges", workspaceId)
                .andExpect(status().isCreated());
    }

    @Test
    void markdownHasTopicsNotesAndLinks() throws Exception {
        var response = getAs(owner, EXPORT, workspaceId, "md")
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition",
                        "attachment; filename=\"dropout-study-" + LocalDate.now(ZoneOffset.UTC) + ".md\""))
                .andReturn().getResponse();
        assertThat(response.getContentType()).startsWith("text/markdown");
        String md = response.getContentAsString(StandardCharsets.UTF_8);

        assertThat(md).startsWith("# Dropout study\n")
                .contains("## Topic: Regularisation", "### Dropout paper", "- Type: Paper",
                        "- Link: <https://example.com/dropout>", "- Tags: must-read", "- Importance: 4 of 5",
                        "Dropout reduces overfitting.", "> We used p = 0.5", "Highlight by Test User",
                        "- answers -> Does dropout help small nets?", "## Not in a topic",
                        "## Relationships", "| Dropout paper | answers | Does dropout help small nets? |")
                .doesNotContain("Full text of the paper");
    }

    @Test
    void jsonHasEverything() throws Exception {
        JsonNode json = read(getAs(owner, EXPORT, workspaceId, "json")
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/json")));

        assertThat(json.get("format").asText()).isEqualTo("researchgraph-export/1");
        assertThat(json.at("/workspace/name").asText()).isEqualTo("Dropout study");
        assertThat(json.get("topics")).hasSize(1);
        assertThat(json.get("tags")).hasSize(1);
        assertThat(json.get("nodes")).hasSize(2);
        JsonNode first = json.get("nodes").get(0);
        assertThat(first.get("title").asText()).isEqualTo("Dropout paper");
        assertThat(first.get("content").asText()).isEqualTo("Full text of the paper");
        assertThat(first.get("tagIds")).hasSize(1);
        assertThat(first.at("/notes/0/quote").asText()).isEqualTo("We used p = 0.5");
        assertThat(json.get("edges")).hasSize(1);
        assertThat(json.at("/edges/0/status").asText()).isEqualTo("ACCEPTED");
        assertThat(json.get("exportedAt").asText()).contains("T");
    }

    @Test
    void pdfIsAReadableDocument() throws Exception {
        byte[] pdf = getAs(owner, EXPORT, workspaceId, "pdf")
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andReturn().getResponse().getContentAsByteArray();

        assertThat(new String(pdf, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            String text = new PDFTextStripper().getText(doc);
            assertThat(text).contains("Dropout study", "Dropout paper", "Relationships", "Page 1 of 1");
        }
    }

    @Test
    void experimentsAreListed() throws Exception {
        plannedExperiment(owner, workspaceId, Map.of("question", "Is 0.83 reproducible?"));

        String md = getAs(owner, EXPORT, workspaceId, "md").andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertThat(md).contains("## Experiments", "### Dropout on two-moons", "- Question: Is 0.83 reproducible?",
                "- Template: dropout\\_two\\_moons", "- 1 run, last one");
        JsonNode json = read(getAs(owner, EXPORT, workspaceId, "json"));
        assertThat(json.at("/experiments/0/runs")).hasSize(1);
    }

    @Test
    void viewersMayExportStrangersMayNot() throws Exception {
        TestUser viewer = register();
        addMember(owner, workspaceId, viewer, "VIEWER");
        getAs(viewer, EXPORT, workspaceId, "md").andExpect(status().isOk());
        getAs(register(), EXPORT, workspaceId, "md").andExpect(status().isForbidden());
        getAs(owner, EXPORT, workspaceId, "docx").andExpect(status().isBadRequest());
    }
}
