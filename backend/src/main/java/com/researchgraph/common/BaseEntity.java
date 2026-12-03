package com.researchgraph.common;

import jakarta.persistence.Column;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.MappedSuperclass;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

//WE are creating an abstract class for the inheritance and not just a normal
//We are doing this to prevent the object creation of the BaseEntity directly
//1. Java inheritance → Child classes receive the parent's fields and accessible methods.
//2. JPA mapping → Those inherited fields become columns in the child's database table.

@Getter
@MappedSuperclass //JPA mapping
public abstract class BaseEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @CreationTimestamp
    @Column(nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(nullable = false)
    private Instant updatedAt;
}
