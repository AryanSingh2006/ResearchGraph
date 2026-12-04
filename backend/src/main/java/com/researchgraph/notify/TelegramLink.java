package com.researchgraph.notify;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "telegram_links")
@Getter
@Setter
@NoArgsConstructor
public class TelegramLink {

    @Id
    @Column(name = "user_id")
    private UUID userId;

    @Column(name = "chat_id", nullable = false, unique = true)
    private long chatId;

    @Column(name = "linked_at", nullable = false)
    private Instant linkedAt;

    public TelegramLink(UUID userId, long chatId) {
        this.userId = userId;
        this.chatId = chatId;
        this.linkedAt = Instant.now();
    }
}
