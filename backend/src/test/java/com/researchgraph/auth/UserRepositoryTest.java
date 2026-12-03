package com.researchgraph.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.support.PostgresTestBase;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

class UserRepositoryTest extends PostgresTestBase {

    @Test
    void findsUserByEmailIgnoringCase() {
        User user = new User();
        user.setEmail("Ada@Example.com");
        user.setPasswordHash("hash");
        user.setDisplayName("Ada");
        userRepository.saveAndFlush(user);
        flushAndClear();

        assertThat(userRepository.findByEmailIgnoreCase("ada@example.com"))
                .hasValueSatisfying(found -> {
                    assertThat(found.getDisplayName()).isEqualTo("Ada");
                    assertThat(found.getCreatedAt()).isNotNull();
                    assertThat(found.getUpdatedAt()).isNotNull();
                });
        assertThat(userRepository.existsByEmailIgnoreCase("ADA@EXAMPLE.COM")).isTrue();
    }

    @Test
    void rejectsSameEmailWithDifferentCase() {
        User first = new User();
        first.setEmail("sam@example.com");
        first.setPasswordHash("hash");
        first.setDisplayName("Sam");
        userRepository.saveAndFlush(first);

        User second = new User();
        second.setEmail("SAM@example.com");
        second.setPasswordHash("hash");
        second.setDisplayName("Sam again");

        assertThatThrownBy(() -> userRepository.saveAndFlush(second))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsSameDisplayNameWithDifferentCase() {
        userRepository.saveAndFlush(new User("lin@example.com", "hash", "Lin"));
        assertThat(userRepository.existsByDisplayNameIgnoreCase("LIN")).isTrue();

        assertThatThrownBy(() -> userRepository.saveAndFlush(new User("lin2@example.com", "hash", "lin")))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
