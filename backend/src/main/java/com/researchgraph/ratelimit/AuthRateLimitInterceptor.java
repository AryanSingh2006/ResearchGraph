package com.researchgraph.ratelimit;

import com.researchgraph.common.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Clock;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.servlet.HandlerInterceptor;

/** Limits login and registration attempts from one client address. */
public class AuthRateLimitInterceptor implements HandlerInterceptor {

    static final String LOGIN_PATH = "/api/v1/auth/login";
    static final String REGISTER_PATH = "/api/v1/auth/register";
    static final String DEMO_PATH = "/api/v1/auth/demo";

    private final RateLimiter login;
    private final RateLimiter register;
    private final RateLimiter demo;

    public AuthRateLimitInterceptor(RateLimitProperties properties, Clock clock) {
        this.login = new RateLimiter(properties.loginPerMinute(), Duration.ofMinutes(1), clock);
        this.register = new RateLimiter(properties.registerPerHour(), Duration.ofHours(1), clock);
        this.demo = new RateLimiter(properties.demoPerHour(), Duration.ofHours(1), clock);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        String path = request.getRequestURI();
        RateLimiter limiter = path.endsWith("/register") ? register : path.endsWith("/demo") ? demo : login;
        // behind a proxy this is the real client address, see server.forward-headers-strategy
        Duration wait = limiter.tryAcquire(request.getRemoteAddr());
        if (!wait.isZero()) {
            long seconds = wait.toSeconds() + 1;
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                    "Too many attempts. Try again in " + seconds + " seconds.");
        }
        return true;
    }
}
