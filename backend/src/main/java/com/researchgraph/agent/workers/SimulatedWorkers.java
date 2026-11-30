package com.researchgraph.agent.workers;

import com.researchgraph.agent.AgentRole;
import com.researchgraph.agent.AgentWorker;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** One simulated worker bean per role that has no real implementation yet. Each is replaced by a real class later. */
@Configuration
public class SimulatedWorkers {

    @Bean
    AgentWorker scoutWorker() {
        return new SimulatedWorker(AgentRole.SCOUT,
                "Would search arXiv and Semantic Scholar for related papers and datasets");
    }

    @Bean
    AgentWorker librarianWorker() {
        return new SimulatedWorker(AgentRole.LIBRARIAN,
                "Would embed the nodes and group them into topics");
    }

    @Bean
    AgentWorker plannerWorker() {
        return new SimulatedWorker(AgentRole.PLANNER,
                "Would draft an experiment plan and a Python script for the question");
    }

    @Bean
    AgentWorker envSetupWorker() {
        return new SimulatedWorker(AgentRole.ENV_SETUP,
                "Would install the allowed packages and download the data the script needs");
    }

    @Bean
    AgentWorker runnerWorker() {
        return new SimulatedWorker(AgentRole.RUNNER,
                "Would run the script in the sandboxed runner with time and memory limits");
    }

    @Bean
    AgentWorker debuggerWorker() {
        return new SimulatedWorker(AgentRole.DEBUGGER,
                "Would classify the error and apply a fix from the Fix Library");
    }

    @Bean
    AgentWorker criticWorker() {
        return new SimulatedWorker(AgentRole.CRITIC,
                "Would compare the run's metrics with the numbers reported in the paper");
    }
}
