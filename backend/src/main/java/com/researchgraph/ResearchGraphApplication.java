package com.researchgraph;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class ResearchGraphApplication {

    public static void main(String[] args) {
        SpringApplication.run(ResearchGraphApplication.class, args);
    }
}
