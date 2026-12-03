package com.researchgraph.experiment;

import com.researchgraph.experiment.SampleService.SampleLoaded;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Experiments")
@RestController
@RequiredArgsConstructor
public class SampleController {

    private final SampleService sampleService;

    @Operation(summary = "Add the Dropout two-moons demo: paper, dataset and question nodes plus the experiment")
    @PostMapping("/api/v1/workspaces/{workspaceId}/samples/dropout-two-moons")
    @ResponseStatus(HttpStatus.CREATED)
    public SampleLoaded dropoutTwoMoons(@PathVariable UUID workspaceId) {
        return sampleService.loadDropoutTwoMoons(workspaceId);
    }
}
