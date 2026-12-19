package com.researchgraph.ratelimit;

import java.time.Clock;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class RateLimitConfig implements WebMvcConfigurer {

    private final RateLimitProperties properties;

    public RateLimitConfig(RateLimitProperties properties) {
        this.properties = properties;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new AuthRateLimitInterceptor(properties, Clock.systemUTC()))
                .addPathPatterns(AuthRateLimitInterceptor.LOGIN_PATH, AuthRateLimitInterceptor.REGISTER_PATH,
                        AuthRateLimitInterceptor.DEMO_PATH);
    }
}
