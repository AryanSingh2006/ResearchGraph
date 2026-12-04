package com.researchgraph.agent;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AgentActionRepository extends JpaRepository<AgentAction, UUID> {

    List<AgentAction> findByWorkspaceIdAndStatusOrderByCreatedAtAsc(UUID workspaceId, ActionStatus status);

    List<AgentAction> findByAgentIdOrderByCreatedAtDesc(UUID agentId);

    List<AgentAction> findByWorkspaceIdOrderByCreatedAtDesc(UUID workspaceId, Pageable page);

    List<AgentAction> findByWorkspaceIdAndStatusOrderByCreatedAtDesc(UUID workspaceId, ActionStatus status, Pageable page);

    Optional<AgentAction> findByIdAndWorkspaceId(UUID id, UUID workspaceId);

    List<AgentAction> findByAgentIdAndStatus(UUID agentId, ActionStatus status);

    List<AgentAction> findByStatus(ActionStatus status);

    long countByWorkspaceIdAndTaskType(UUID workspaceId, TaskType taskType);

    long countByWorkspaceIdAndStatus(UUID workspaceId, ActionStatus status);

    long countByAgentIdAndStatusAndIdNot(UUID agentId, ActionStatus status, UUID excludedId);

    List<AgentAction> findByWorkspaceIdAndTaskTypeAndStatusIn(UUID workspaceId, TaskType taskType,
                                                              Collection<ActionStatus> statuses);

    /**
     * Lock held until the transaction ends, one per workspace, so two task requests that arrive at the same moment
     * are checked one after the other. pg_advisory_xact_lock returns void, hence the count around it.
     */
    @Query(value = "select count(*) from (select pg_advisory_xact_lock(hashtextextended(:key, 0))) l",
            nativeQuery = true)
    long lockForTasks(@Param("key") String key);

    /** Row lock, so the same action is never started twice. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from AgentAction a where a.id = :id")
    Optional<AgentAction> findForUpdate(@Param("id") UUID id);

    /** [agentId, count] of actions that are still open, per agent; used to break ties. */
    @Query("""
            select a.agentId, count(a) from AgentAction a
            where a.workspaceId = :workspaceId and a.status in :statuses
            group by a.agentId
            """)
    List<Object[]> countByAgent(@Param("workspaceId") UUID workspaceId,
                                @Param("statuses") Collection<ActionStatus> statuses);

    /**
     * Merge: the retired agent's history moves to the agent it was merged into. Clears the persistence context
     * afterwards, otherwise an action still held in memory is written back with its old agent id at commit.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update AgentAction a set a.agentId = :to where a.agentId = :from")
    int reassign(@Param("from") UUID from, @Param("to") UUID to);

    /** The Critic's latest finished comparison for an experiment, for the reproducibility card. */
    @Query(value = """
            select * from agent_actions
            where workspace_id = :workspaceId and task_type = 'COMPARE_RESULTS' and status = 'DONE'
              and result ->> 'experimentId' = :experimentId
            order by finished_at desc limit 1
            """, nativeQuery = true)
    Optional<AgentAction> findLatestComparison(@Param("workspaceId") UUID workspaceId,
                                               @Param("experimentId") String experimentId);
}
