package com.researchgraph.timeline;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/** Every kind of map change. The entity type is stored next to the event so the timeline can filter by it. */
@Getter
@RequiredArgsConstructor
public enum MapEventType {
    NODE_CREATED("NODE"),
    NODE_UPDATED("NODE"),
    NODE_DELETED("NODE"),
    NODE_TAGS_SET("NODE"),
    EDGE_CREATED("EDGE"),
    EDGE_UPDATED("EDGE"),
    EDGE_ACCEPTED("EDGE"),
    EDGE_REJECTED("EDGE"),
    EDGE_DELETED("EDGE"),
    TOPIC_CREATED("TOPIC"),
    TOPIC_UPDATED("TOPIC"),
    TOPIC_DELETED("TOPIC"),
    TAG_CREATED("TAG"),
    TAG_DELETED("TAG"),
    NOTE_CREATED("NOTE"),
    NOTE_UPDATED("NOTE"),
    NOTE_DELETED("NOTE");

    private final String entityType;
}
