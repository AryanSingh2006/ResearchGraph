package com.researchgraph.agent;

import java.util.function.Supplier;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** A short write transaction for workers, used after the slow (LLM) part of a job is done. */
@Component
public class AgentTx {

    private final TransactionTemplate tx;

    public AgentTx(PlatformTransactionManager transactionManager) {
        this.tx = new TransactionTemplate(transactionManager);
        // always its own transaction, also when the job runs inside another transaction's afterCommit
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    public <T> T write(Supplier<T> work) {
        return tx.execute(status -> work.get());
    }

    public void run(Runnable work) {
        tx.executeWithoutResult(status -> work.run());
    }
}
