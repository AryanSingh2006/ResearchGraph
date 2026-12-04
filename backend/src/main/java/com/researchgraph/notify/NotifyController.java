package com.researchgraph.notify;

import com.researchgraph.auth.CurrentUser;
import com.researchgraph.notify.TelegramLinkService.LinkCode;
import com.researchgraph.notify.TelegramLinkService.TelegramStatus;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Notifications")
@RestController
@RequestMapping("/api/v1/notify/telegram")
@RequiredArgsConstructor
public class NotifyController {

    private final TelegramLinkService links;

    @Operation(summary = "Is the bot set up on this server, and is my Telegram linked?")
    @GetMapping
    public TelegramStatus status() {
        return links.status(CurrentUser.id());
    }

    @Operation(summary = "One-time code and t.me link that connects a Telegram chat to my account (10 minutes)")
    @PostMapping("/link")
    public LinkCode link() {
        return links.createCode(CurrentUser.id());
    }

    @Operation(summary = "Stop Telegram messages")
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unlink() {
        links.unlink(CurrentUser.id());
    }
}
