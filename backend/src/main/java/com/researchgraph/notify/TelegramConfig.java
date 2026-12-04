package com.researchgraph.notify;

import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class TelegramConfig {

    static final String TOKEN_SET = "!'${researchgraph.telegram.bot-token:}'.isBlank()";

    @Bean
    @ConditionalOnExpression(TOKEN_SET)
    TelegramApi telegramApi(TelegramProperties properties) {
        return new HttpTelegramApi(properties);
    }
}
