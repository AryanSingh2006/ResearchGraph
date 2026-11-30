package com.researchgraph.agent;

import com.researchgraph.graph.EdgeStatus;
import com.researchgraph.graph.LinkDecidedEvent;
import com.researchgraph.timeline.MapEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Rates a Linker per suggestion: accepted 1.0, edited and then accepted 0.6, rejected 0.0.
 * Links the user drew themselves have no agent and are ignored.
 */
@Component
@RequiredArgsConstructor
public class LinkRewardListener {

    private final RewardService rewardService;
    private final MapEventRepository mapEventRepository;

    @EventListener
    public void onLinkDecided(LinkDecidedEvent event) {
        if (event.suggestedByAgent() == null) {
            return;
        }
        double reward;
        if (event.decision() == EdgeStatus.REJECTED) {
            reward = Scoring.REJECTED;
        } else {
            reward = mapEventRepository.wasEditedWhileSuggested(event.edgeId()) ? Scoring.EDITED : Scoring.ACCEPTED;
        }
        rewardService.reward(event.suggestedByAgent(), TaskType.SUGGEST_LINKS, reward);
    }
}
