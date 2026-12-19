package com.researchgraph.auth;

import com.researchgraph.common.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
public class User extends BaseEntity {

    @Column(nullable = false, length = 320)
    private String email;

    @Column(nullable = false, length = 100)
    private String passwordHash;

    @Column(nullable = false, length = 100)
    private String displayName;

    /** True for the throwaway accounts made by the demo button; see DemoCleanup. */
    @Column(name = "is_demo", nullable = false)
    private boolean demo;

    public User(String email, String passwordHash, String displayName){
        this.email = email;
        this.passwordHash = passwordHash;
        this.displayName = displayName;
    }
}
