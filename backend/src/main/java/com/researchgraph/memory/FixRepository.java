package com.researchgraph.memory;

import com.researchgraph.experiment.ErrorClass;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface FixRepository extends JpaRepository<Fix, UUID> {

    Optional<Fix> findByErrorClassAndErrorSignature(ErrorClass errorClass, String errorSignature);

    List<Fix> findByErrorClassOrderByTimesSucceededDesc(ErrorClass errorClass);
}
