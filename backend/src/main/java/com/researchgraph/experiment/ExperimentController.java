package com.researchgraph.experiment;

import com.researchgraph.experiment.ExperimentDtos.ExperimentCreateRequest;
import com.researchgraph.experiment.ExperimentDtos.ExperimentResponse;
import com.researchgraph.experiment.ExperimentDtos.ExperimentSummary;
import com.researchgraph.experiment.ExperimentDtos.RunRequest;
import com.researchgraph.experiment.ExperimentDtos.RunResponse;
import com.researchgraph.experiment.ExperimentDtos.RunStarted;
import com.researchgraph.experiment.ExperimentDtos.Suggestion;
import com.researchgraph.experiment.ExperimentDtos.TemplateResponse;
import com.researchgraph.experiment.ExperimentDtos.WhatIfRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Experiments")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ExperimentController {

    private final ExperimentService experimentService;

    @Operation(summary = "Built-in experiment templates with their settings and ranges")
    @GetMapping("/experiment-templates")
    public List<TemplateResponse> templates() {
        return experimentService.templates();
    }

    @GetMapping("/workspaces/{workspaceId}/experiments")
    public List<ExperimentSummary> list(@PathVariable UUID workspaceId) {
        return experimentService.list(workspaceId);
    }

    @Operation(summary = "Create an experiment from a paper, question or idea. The Planner starts on it at once; "
            + "the first run then waits for approval.")
    @PostMapping("/workspaces/{workspaceId}/experiments")
    @ResponseStatus(HttpStatus.CREATED)
    public ExperimentResponse create(@PathVariable UUID workspaceId,
                                     @Valid @RequestBody ExperimentCreateRequest request) {
        return experimentService.create(workspaceId, request);
    }

    @Operation(summary = "Experiment with its runs and reproducibility card")
    @GetMapping("/workspaces/{workspaceId}/experiments/{experimentId}")
    public ExperimentResponse get(@PathVariable UUID workspaceId, @PathVariable UUID experimentId) {
        return experimentService.get(workspaceId, experimentId);
    }

    @Operation(summary = "Run the planned script again, optionally with other settings")
    @PostMapping("/workspaces/{workspaceId}/experiments/{experimentId}/runs")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public RunStarted startRun(@PathVariable UUID workspaceId, @PathVariable UUID experimentId,
                               @RequestBody(required = false) RunRequest request) {
        return experimentService.startRun(workspaceId, experimentId, request == null ? null : request.params());
    }

    @Operation(summary = "Re-run the latest successful run with changed settings")
    @PostMapping("/workspaces/{workspaceId}/experiments/{experimentId}/what-if")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public RunStarted whatIf(@PathVariable UUID workspaceId, @PathVariable UUID experimentId,
                             @Valid @RequestBody WhatIfRequest request) {
        return experimentService.whatIf(workspaceId, experimentId, request.params(), request.note());
    }

    @Operation(summary = "Next-best experiments, from the runs so far")
    @GetMapping("/workspaces/{workspaceId}/experiments/{experimentId}/suggestions")
    public List<Suggestion> suggestions(@PathVariable UUID workspaceId, @PathVariable UUID experimentId) {
        return experimentService.suggestions(workspaceId, experimentId);
    }

    @Operation(summary = "Run status, logs, metrics, environment and the fixes that led to it")
    @GetMapping("/workspaces/{workspaceId}/runs/{runId}")
    public RunResponse run(@PathVariable UUID workspaceId, @PathVariable UUID runId) {
        return experimentService.run(workspaceId, runId);
    }
}
