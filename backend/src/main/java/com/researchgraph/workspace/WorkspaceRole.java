package com.researchgraph.workspace;

/** Declared strongest first, so "at least" is an ordinal comparison. */
public enum WorkspaceRole {
    OWNER,
    EDITOR,
    VIEWER;

    public boolean atLeast(WorkspaceRole required) {
        return ordinal() <= required.ordinal();
    }
}
