package com.researchgraph.demo;

import com.researchgraph.auth.AuthDtos.TokenResponse;
import com.researchgraph.auth.TokenService;
import com.researchgraph.auth.User;
import com.researchgraph.auth.UserRepository;
import com.researchgraph.common.ApiException;
import com.researchgraph.experiment.SampleService;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceRequest;
import com.researchgraph.workspace.WorkspaceDtos.WorkspaceResponse;
import com.researchgraph.workspace.WorkspaceService;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Creates a throwaway user with a workspace that already holds the Dropout sample, so a visitor can try the
 * whole flow without filling in a form. The services used here read the current user from the security context,
 * so the context is set to the new user while the workspace is built and put back afterwards.
 */
@Service
@RequiredArgsConstructor
public class DemoService {

    public static final String DEMO_EMAIL_DOMAIN = "demo.invalid";

    private final DemoProperties properties;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final JwtDecoder jwtDecoder;
    private final WorkspaceService workspaceService;
    private final SampleService sampleService;

    public record DemoSession(TokenResponse tokens, UUID workspaceId) {
    }

    @Transactional
    public DemoSession start() {
        if (!properties.enabled()) {
            throw ApiException.notFound("The demo is switched off");
        }
        String tag = UUID.randomUUID().toString().substring(0, 8);
        // the password is random and never shown, so nobody can sign in to a demo account with the login form
        User user = new User("demo-" + tag + "@" + DEMO_EMAIL_DOMAIN,
                passwordEncoder.encode(UUID.randomUUID().toString()), "Demo visitor " + tag);
        user.setDemo(true);
        userRepository.save(user);
        TokenResponse tokens = tokenService.issue(user);

        SecurityContext previous = SecurityContextHolder.getContext();
        SecurityContext asDemoUser = SecurityContextHolder.createEmptyContext();
        asDemoUser.setAuthentication(new JwtAuthenticationToken(jwtDecoder.decode(tokens.accessToken())));
        SecurityContextHolder.setContext(asDemoUser);
        try {
            WorkspaceResponse workspace = workspaceService.create(new WorkspaceRequest("Dropout demo",
                    "Reproduce Dropout (Srivastava et al., 2014) on the two-moons dataset."));
            sampleService.loadDropoutTwoMoons(workspace.id());
            return new DemoSession(tokens, workspace.id());
        } finally {
            SecurityContextHolder.setContext(previous);
        }
    }
}
