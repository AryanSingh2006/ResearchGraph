package com.researchgraph.live;

import com.researchgraph.workspace.WorkspaceMemberRepository;
import java.security.Principal;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageDeliveryException;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Component;

/**
 * Auth for the live feed. The WebSocket handshake is public; the STOMP CONNECT frame must carry
 * "Authorization: Bearer &lt;accessToken&gt;", and every SUBSCRIBE to a workspace topic is checked against
 * membership. Clients only listen, so SEND is refused.
 */
@Component
@RequiredArgsConstructor
public class StompAuthInterceptor implements ChannelInterceptor {

    private static final Pattern WORKSPACE_TOPIC =
            Pattern.compile("^/topic/workspaces/([0-9a-fA-F-]{36})/(actions|agents|map|runs|runs/[0-9a-fA-F-]{36}/log)$");

    private final JwtDecoder jwtDecoder;
    private final WorkspaceMemberRepository memberRepository;

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }
        StompCommand command = accessor.getCommand();
        if (command == StompCommand.CONNECT) {
            accessor.setUser(authenticate(accessor.getFirstNativeHeader("Authorization")));
        } else if (command == StompCommand.SUBSCRIBE) {
            checkSubscription(accessor.getUser(), accessor.getDestination());
        } else if (command == StompCommand.SEND) {
            throw new MessageDeliveryException("The live feed is read-only");
        }
        return message;
    }

    private JwtAuthenticationToken authenticate(String header) {
        if (header == null || !header.startsWith("Bearer ")) {
            throw new MessageDeliveryException("Authentication required");
        }
        try {
            return new JwtAuthenticationToken(jwtDecoder.decode(header.substring("Bearer ".length())));
        } catch (JwtException e) {
            throw new MessageDeliveryException("Invalid or expired token");
        }
    }

    private void checkSubscription(Principal user, String destination) {
        if (!(user instanceof JwtAuthenticationToken jwt) || destination == null) {
            throw new MessageDeliveryException("Authentication required");
        }
        Matcher topic = WORKSPACE_TOPIC.matcher(destination);
        if (!topic.matches()) {
            throw new MessageDeliveryException("Unknown topic " + destination);
        }
        UUID workspaceId = UUID.fromString(topic.group(1));
        UUID userId = UUID.fromString(jwt.getToken().getSubject());
        if (memberRepository.findByWorkspaceIdAndUserId(workspaceId, userId).isEmpty()) {
            throw new MessageDeliveryException("You do not have access to this workspace");
        }
    }
}
