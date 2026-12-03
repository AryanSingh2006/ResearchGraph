package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentWorker;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Simulated worker beans for roles that have no real implementation yet. Only the Scout is left. */
@Configuration
public class SimulatedWorkers {

    @Bean
    AgentWorker scoutWorker() {
        return new SimulatedWorker(AgentRole.SCOUT,
                "Would search arXiv and Semantic Scholar for related papers and datasets");
    }
}
