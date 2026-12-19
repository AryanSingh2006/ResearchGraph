package com.researchgraph.demo;

import com.researchgraph.demo.DemoService.DemoSession;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Auth")
@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class DemoController {

    private final DemoService demoService;

    @Operation(summary = "Create a throwaway demo account with the Dropout sample loaded and sign it in")
    @SecurityRequirements
    @PostMapping("/demo")
    @ResponseStatus(HttpStatus.CREATED)
    public DemoSession start() {
        return demoService.start();
    }
}
