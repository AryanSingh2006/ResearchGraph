package com.researchgraph.timeline;

import com.researchgraph.timeline.TimelineDtos.TimelinePage;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.Min;
import java.time.Instant;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Timeline")
@RestController
@RequiredArgsConstructor
public class TimelineController {

    private final TimelineService timelineService;

    @Operation(summary = "Map changes in the order they happened, with who made them. Page with afterId = the "
            + "previous page's nextAfterId; limit is at most 2000. from / to (ISO instants) narrow the time window.")
    @GetMapping("/api/v1/workspaces/{workspaceId}/timeline")
    public TimelinePage timeline(
            @PathVariable UUID workspaceId,
            @RequestParam(required = false) @Min(0) Long afterId,
            @RequestParam(required = false) @Min(1) Integer limit,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to) {
        return timelineService.page(workspaceId, afterId, limit, from, to);
    }
}
