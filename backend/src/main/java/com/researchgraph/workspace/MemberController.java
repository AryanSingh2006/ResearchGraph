package com.researchgraph.workspace;

import com.researchgraph.workspace.WorkspaceDtos.MemberRequest;
import com.researchgraph.workspace.WorkspaceDtos.MemberResponse;
import com.researchgraph.workspace.WorkspaceDtos.MemberRoleRequest;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Tag(name = "Members")
@RestController
@RequestMapping("/api/v1/workspaces/{workspaceId}/members")
@RequiredArgsConstructor
public class MemberController {

    private final MemberService memberService;

    @GetMapping
    public List<MemberResponse> list(@PathVariable UUID workspaceId) {
        return memberService.list(workspaceId);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MemberResponse add(@PathVariable UUID workspaceId, @Valid @RequestBody MemberRequest request) {
        return memberService.add(workspaceId, request);
    }

    @PatchMapping("/{userId}")
    public MemberResponse changeRole(@PathVariable UUID workspaceId, @PathVariable UUID userId,
                                     @Valid @RequestBody MemberRoleRequest request) {
        return memberService.changeRole(workspaceId, userId, request.role());
    }

    @DeleteMapping("/{userId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable UUID workspaceId, @PathVariable UUID userId) {
        memberService.remove(workspaceId, userId);
    }
}
