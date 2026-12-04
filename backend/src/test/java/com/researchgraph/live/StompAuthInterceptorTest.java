package com.researchgraph.live;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.researchgraph.workspace.WorkspaceMember;
import com.researchgraph.workspace.WorkspaceMemberRepository;
import java.security.Principal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

class StompAuthInterceptorTest {

    private final JwtDecoder decoder = mock(JwtDecoder.class);
    private final WorkspaceMemberRepository members = mock(WorkspaceMemberRepository.class);
    private final StompAuthInterceptor interceptor = new StompAuthInterceptor(decoder, members);
    private final UUID userId = UUID.randomUUID();
    private final UUID workspaceId = UUID.randomUUID();

    @Test
    void connectNeedsAValidBearerToken() {
        when(decoder.decode("good")).thenReturn(jwt());
        when(decoder.decode("bad")).thenThrow(new BadJwtException("expired"));

        Message<?> connected = interceptor.preSend(frame(StompCommand.CONNECT, null, "Bearer good", null), null);
        assertThat(StompHeaderAccessor.wrap(connected).getUser()).isInstanceOf(JwtAuthenticationToken.class);

        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.CONNECT, null, null, null), null))
                .isInstanceOf(MessageDeliveryException.class).hasMessage("Authentication required");
        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.CONNECT, null, "Basic abc", null), null))
                .hasMessage("Authentication required");
        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.CONNECT, null, "Bearer bad", null), null))
                .hasMessage("Invalid or expired token");
    }

    @Test
    void membersMaySubscribeToTheirWorkspaceTopicsOnly() {
        JwtAuthenticationToken user = new JwtAuthenticationToken(jwt());
        when(members.findByWorkspaceIdAndUserId(workspaceId, userId)).thenReturn(Optional.of(mock(WorkspaceMember.class)));
        String base = "/topic/workspaces/" + workspaceId;

        for (String topic : new String[]{"/actions", "/agents", "/map", "/runs", "/runs/" + UUID.randomUUID() + "/log"}) {
            interceptor.preSend(frame(StompCommand.SUBSCRIBE, base + topic, null, user), null);
        }
        assertThatThrownBy(() -> interceptor.preSend(
                frame(StompCommand.SUBSCRIBE, "/topic/workspaces/" + UUID.randomUUID() + "/map", null, user), null))
                .hasMessage("You do not have access to this workspace");
        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.SUBSCRIBE, base + "/secrets", null, user), null))
                .hasMessageStartingWith("Unknown topic");
        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.SUBSCRIBE, base + "/map", null, null), null))
                .hasMessage("Authentication required");
    }

    @Test
    void clientsCannotSendAndOtherFramesPassThrough() {
        assertThatThrownBy(() -> interceptor.preSend(frame(StompCommand.SEND, "/app/x", null, null), null))
                .hasMessage("The live feed is read-only");
        Message<?> disconnect = frame(StompCommand.DISCONNECT, null, null, null);
        assertThat(interceptor.preSend(disconnect, null)).isSameAs(disconnect);
    }

    private Jwt jwt() {
        return Jwt.withTokenValue("t").header("alg", "HS256").subject(userId.toString())
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60)).build();
    }

    private static Message<byte[]> frame(StompCommand command, String destination, String authorization, Principal user) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(command);
        if (destination != null) {
            accessor.setDestination(destination);
        }
        if (authorization != null) {
            accessor.addNativeHeader("Authorization", authorization);
        }
        accessor.setUser(user);
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }
}
