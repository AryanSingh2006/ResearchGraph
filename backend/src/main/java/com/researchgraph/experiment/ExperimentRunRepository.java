package com.researchgraph.experiment;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ExperimentRunRepository extends JpaRepository<ExperimentRun, UUID> {

    List<ExperimentRun> findByExperimentIdOrderByCreatedAtAsc(UUID experimentId);

    List<ExperimentRun> findByExperimentIdInOrderByCreatedAtAsc(Collection<UUID> experimentIds);

    /** Runs that used a fix, limited to the given workspaces (the Fix Library is shared, the runs are not). */
    @Query("select r from ExperimentRun r, Experiment e where r.experimentId = e.id and r.fixId = :fixId "
            + "and e.workspaceId in :workspaceIds order by r.createdAt desc")
    List<ExperimentRun> findFixUses(@Param("fixId") UUID fixId, @Param("workspaceIds") Collection<UUID> workspaceIds);
}
