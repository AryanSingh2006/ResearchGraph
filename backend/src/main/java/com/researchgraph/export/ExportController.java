package com.researchgraph.export;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.researchgraph.common.ApiException;
import com.researchgraph.export.ExportService.Export;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Export")
@RestController
@RequiredArgsConstructor
public class ExportController {

    private final ExportService exportService;
    private final ObjectMapper objectMapper;

    @Operation(summary = "Download the workspace: format=md or pdf (links, notes, relationships, experiments) "
            + "or json (everything, node content included)")
    @GetMapping("/api/v1/workspaces/{workspaceId}/export")
    public ResponseEntity<byte[]> export(@PathVariable UUID workspaceId,
                                         @RequestParam(defaultValue = "md") String format) throws JsonProcessingException {
        String kind = format.toLowerCase(Locale.ROOT);
        if (!kind.equals("md") && !kind.equals("pdf") && !kind.equals("json")) {
            throw ApiException.badRequest("format must be md, pdf or json");
        }
        Export export = exportService.export(workspaceId, kind.equals("json"));
        byte[] body;
        MediaType type;
        switch (kind) {
            case "json" -> {
                body = objectMapper.copy().enable(SerializationFeature.INDENT_OUTPUT)
                        .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS).writeValueAsBytes(export.json());
                type = MediaType.APPLICATION_JSON;
            }
            case "pdf" -> {
                body = PdfRenderer.render(export.document());
                type = MediaType.APPLICATION_PDF;
            }
            default -> {
                body = MarkdownRenderer.render(export.document()).getBytes(StandardCharsets.UTF_8);
                type = new MediaType("text", "markdown", StandardCharsets.UTF_8);
            }
        }
        return ResponseEntity.ok()
                .contentType(type)
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename(export.baseName() + "." + kind).build().toString())
                .body(body);
    }
}
