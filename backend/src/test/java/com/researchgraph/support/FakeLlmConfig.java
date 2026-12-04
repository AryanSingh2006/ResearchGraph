package com.researchgraph.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/** Replaces the real LLM client, the runner and Telegram in tests, so no Ollama, Gemini, Python or network is needed. */
@TestConfiguration
public class FakeLlmConfig {

    @Bean
    @Primary
    FakeLlmClient fakeLlmClient() {
        return new FakeLlmClient();
    }

    @Bean
    @Primary
    FakeRunnerClient fakeRunnerClient() {
        return new FakeRunnerClient();
    }

    @Bean
    FakeTelegramApi fakeTelegramApi() {
        return new FakeTelegramApi();
    }
}
