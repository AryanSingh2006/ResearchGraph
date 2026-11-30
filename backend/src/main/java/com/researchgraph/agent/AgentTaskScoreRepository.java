package com.researchgraph.agent;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AgentTaskScoreRepository extends JpaRepository<AgentTaskScore, AgentTaskScore.Key> {

    List<AgentTaskScore> findByAgentIdIn(Collection<UUID> agentIds);

    List<AgentTaskScore> findByAgentId(UUID agentId);

    List<AgentTaskScore> findByAgentIdInAndTaskType(Collection<UUID> agentIds, TaskType taskType);

    /** Row lock, so two rewards for the same agent at the same moment cannot overwrite each other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from AgentTaskScore s where s.agentId = :agentId and s.taskType = :taskType")
    Optional<AgentTaskScore> findForUpdate(@Param("agentId") UUID agentId, @Param("taskType") TaskType taskType);
}
