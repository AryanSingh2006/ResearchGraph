package com.researchgraph.graph;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.researchgraph.support.PostgresTestBase;
import com.researchgraph.workspace.Workspace;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;

class GraphRepositoryTest extends PostgresTestBase {

    @Autowired
    private NodeRepository nodeRepository;

    @Autowired
    private EdgeRepository edgeRepository;

    @Autowired
    private TagRepository tagRepository;

    @Autowired
    private TopicRepository topicRepository;

    @Autowired
    private NoteRepository noteRepository;

    private UUID workspaceId;

    @BeforeEach
    void setUp() {
        Workspace workspace = newWorkspace();
        workspaceId = workspace.getId();
    }

    @Test
    void storesNodeWithMetadataEmbeddingTopicAndTags() {
        Topic topic = new Topic();
        topic.setWorkspaceId(workspaceId);
        topic.setName("Regularisation");
        topicRepository.saveAndFlush(topic);

        Tag tag = new Tag();
        tag.setWorkspaceId(workspaceId);
        tag.setName("must-read");
        tagRepository.saveAndFlush(tag);

        Node node = node(NodeType.PAPER, "Dropout paper", null);
        node.setTopicId(topic.getId());
        node.setMetadata(Map.of("year", 2014, "venue", "JMLR"));
        node.setEmbedding(unitVector(3));
        node.getTags().add(tag);
        nodeRepository.saveAndFlush(node);
        flushAndClear();

        Node loaded = nodeRepository.findById(node.getId()).orElseThrow();
        assertThat(loaded.getMetadata()).containsEntry("year", 2014).containsEntry("venue", "JMLR");
        assertThat(loaded.getEmbedding()).hasSize(Node.EMBEDDING_DIMENSIONS);
        assertThat(loaded.getEmbedding()[3]).isEqualTo(1.0f);
        assertThat(loaded.getTags()).extracting(Tag::getName).containsExactly("must-read");
        assertThat(nodeRepository.findByWorkspaceIdAndTopicId(workspaceId, topic.getId())).hasSize(1);
    }

    @Test
    void fullTextSearchMatchesStemmedWordsInSummary() {
        Node dropout = node(NodeType.PAPER, "Dropout: A Simple Way to Prevent Neural Networks from Overfitting",
                "Randomly drops units during training to reduce co-adaptation.");
        Node moons = node(NodeType.DATASET, "Two moons dataset", "Toy 2D classification data.");
        nodeRepository.saveAllAndFlush(java.util.List.of(dropout, moons));

        assertThat(nodeRepository.searchText(workspaceId, "unit training", 10))
                .extracting(Node::getId)
                .containsExactly(dropout.getId());
        assertThat(nodeRepository.searchText(workspaceId, "classification", 10))
                .extracting(Node::getId)
                .containsExactly(moons.getId());
    }

    @Test
    void searchToleratesTyposInTitle() {
        Node dropout = node(NodeType.PAPER, "Dropout: A Simple Way to Prevent Neural Networks from Overfitting", null);
        nodeRepository.saveAndFlush(dropout);

        // "nueral" has no full text match, so only the trigram word similarity can find it
        assertThat(nodeRepository.searchText(workspaceId, "nueral network", 10))
                .extracting(Node::getId)
                .containsExactly(dropout.getId());
    }

    @Test
    void searchStaysInsideWorkspace() {
        nodeRepository.saveAndFlush(node(NodeType.PAPER, "Dropout paper", null));

        UUID otherWorkspace = newWorkspace().getId();
        assertThat(nodeRepository.searchText(otherWorkspace, "dropout", 10)).isEmpty();
    }

    @Test
    void findsNearestNodesByEmbedding() {
        Node first = node(NodeType.PAPER, "first", null);
        first.setEmbedding(unitVector(0));
        Node second = node(NodeType.PAPER, "second", null);
        second.setEmbedding(unitVector(1));
        Node noEmbedding = node(NodeType.NOTE, "no embedding yet", null);
        nodeRepository.saveAllAndFlush(java.util.List.of(first, second, noEmbedding));

        float[] query = unitVector(1);
        query[0] = 0.2f;

        assertThat(nodeRepository.findNearest(workspaceId, query, 5))
                .extracting(Node::getId)
                .containsExactly(second.getId(), first.getId());
    }

    @Test
    void filtersEdgesByStatus() {
        Node paper = nodeRepository.saveAndFlush(node(NodeType.PAPER, "Dropout paper", null));
        Node question = nodeRepository.saveAndFlush(node(NodeType.QUESTION, "Does dropout help?", null));

        Edge suggested = new Edge();
        suggested.setWorkspaceId(workspaceId);
        suggested.setSourceId(question.getId());
        suggested.setTargetId(paper.getId());
        suggested.setType("QUESTION_ANSWER");
        suggested.setReason("The paper reports results on this exact question.");
        suggested.setStatus(EdgeStatus.SUGGESTED);
        edgeRepository.saveAndFlush(suggested);

        assertThat(edgeRepository.findByWorkspaceIdAndStatus(workspaceId, EdgeStatus.SUGGESTED))
                .extracting(Edge::getId)
                .containsExactly(suggested.getId());
        assertThat(edgeRepository.findByWorkspaceIdAndStatus(workspaceId, EdgeStatus.ACCEPTED)).isEmpty();
    }

    @Test
    void rejectsUnknownEdgeStatus() {
        Node a = nodeRepository.saveAndFlush(node(NodeType.PAPER, "a", null));
        Node b = nodeRepository.saveAndFlush(node(NodeType.PAPER, "b", null));

        assertThatThrownBy(() -> jdbc.update(
                "insert into edges (workspace_id, source_id, target_id, status) values (?, ?, ?, 'MAYBE')",
                workspaceId, a.getId(), b.getId()))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rejectsEdgeFromNodeToItself() {
        Node a = nodeRepository.saveAndFlush(node(NodeType.PAPER, "a", null));
        Edge loop = new Edge();
        loop.setWorkspaceId(workspaceId);
        loop.setSourceId(a.getId());
        loop.setTargetId(a.getId());

        assertThatThrownBy(() -> edgeRepository.saveAndFlush(loop))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void searchesNoteText() {
        Node paper = nodeRepository.saveAndFlush(node(NodeType.PAPER, "Dropout paper", null));
        Note note = new Note();
        note.setWorkspaceId(workspaceId);
        note.setNodeId(paper.getId());
        note.setKind(NoteKind.HIGHLIGHT);
        note.setBody("Check the learning rate they used");
        note.setQuote("We used a high momentum of 0.95");
        noteRepository.saveAndFlush(note);

        assertThat(noteRepository.searchText(workspaceId, "momentum", 10))
                .extracting(Note::getId)
                .containsExactly(note.getId());
        assertThat(noteRepository.findByNodeIdOrderByCreatedAtAsc(paper.getId())).hasSize(1);
    }

    private Node node(NodeType type, String title, String summary) {
        Node node = new Node();
        node.setWorkspaceId(workspaceId);
        node.setType(type);
        node.setTitle(title);
        node.setSummary(summary);
        return node;
    }

    private static float[] unitVector(int index) {
        float[] vector = new float[Node.EMBEDDING_DIMENSIONS];
        vector[index] = 1.0f;
        return vector;
    }
}
