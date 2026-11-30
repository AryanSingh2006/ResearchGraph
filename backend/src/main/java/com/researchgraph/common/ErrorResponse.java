package com.researchgraph.common;

import java.time.Instant;
import java.util.Map;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.HttpStatus;

/** The one error body every endpoint returns. */
public record ErrorResponse(
        Instant timestamp,
        int status,
        String error,
        String message,
        String path,
        Map<String, String> details) {

    public static ErrorResponse of(HttpStatusCode status, String message, String path, Map<String, String> details) {
        HttpStatus known = HttpStatus.resolve(status.value());
        String error = known != null ? known.getReasonPhrase() : "Error";
        return new ErrorResponse(Instant.now(), status.value(), error, message, path, details == null ? Map.of() : details);
    }
}
