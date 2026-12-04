package com.researchgraph.notify;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface TelegramLinkRepository extends JpaRepository<TelegramLink, UUID> {

    Optional<TelegramLink> findByChatId(long chatId);

    @Modifying
    @Query("delete from TelegramLink l where l.chatId = :chatId")
    void deleteByChatId(@Param("chatId") long chatId);
}
