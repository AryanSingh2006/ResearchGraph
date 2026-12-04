import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BASE_URL,
  MAX_IMPORT_ITEMS,
  MAX_TITLE_LENGTH,
  apiUrl,
  buildImportBody,
  cleanTitle,
  errorMessage,
  filterTabs,
  guessNodeType,
  isLocalBackend,
  isSendableUrl,
  normalizeBaseUrl,
  originPattern,
  pickWorkspaceId,
  resultLine,
  sendLabel,
  shouldRefresh,
  writableWorkspaces,
} from './lib.js';

describe('normalizeBaseUrl', () => {
  it('falls back to the default for empty input', () => {
    assert.equal(normalizeBaseUrl(''), DEFAULT_BASE_URL);
    assert.equal(normalizeBaseUrl('   '), DEFAULT_BASE_URL);
    assert.equal(normalizeBaseUrl(undefined), DEFAULT_BASE_URL);
  });

  it('adds http:// when the scheme is missing', () => {
    assert.equal(normalizeBaseUrl('localhost:8080'), 'http://localhost:8080');
    assert.equal(normalizeBaseUrl('192.168.1.20:8080'), 'http://192.168.1.20:8080');
  });

  it('strips trailing slashes and a trailing /api/v1', () => {
    assert.equal(normalizeBaseUrl('http://localhost:8080/'), 'http://localhost:8080');
    assert.equal(normalizeBaseUrl('http://localhost:8080/api/v1'), 'http://localhost:8080');
    assert.equal(normalizeBaseUrl('http://localhost:8080/api/v1/'), 'http://localhost:8080');
    assert.equal(normalizeBaseUrl('https://rg.example.org/API/V1///'), 'https://rg.example.org');
  });

  it('keeps a path prefix for backends behind a proxy', () => {
    assert.equal(normalizeBaseUrl('https://example.org/rg/'), 'https://example.org/rg');
    assert.equal(normalizeBaseUrl('https://example.org/rg/api/v1'), 'https://example.org/rg');
  });

  it('drops query strings and fragments', () => {
    assert.equal(normalizeBaseUrl('http://localhost:8080/?x=1#top'), 'http://localhost:8080');
  });

  it('lowercases the host and removes default ports', () => {
    assert.equal(normalizeBaseUrl('HTTP://LocalHost:80'), 'http://localhost');
    assert.equal(normalizeBaseUrl('https://Example.org:443/'), 'https://example.org');
  });

  it('rejects other schemes and credentials', () => {
    assert.throws(() => normalizeBaseUrl('ftp://example.org'), /http:\/\/ or https:\/\//);
    assert.throws(() => normalizeBaseUrl('chrome://extensions'), /http:\/\/ or https:\/\//);
    assert.throws(() => normalizeBaseUrl('http://user:pw@example.org'), /user name or password/);
  });

  it('rejects garbage', () => {
    assert.throws(() => normalizeBaseUrl('http://exa mple.org'), /not a valid URL/);
  });
});

describe('apiUrl', () => {
  it('joins base, prefix and path', () => {
    assert.equal(apiUrl('http://localhost:8080', '/workspaces'), 'http://localhost:8080/api/v1/workspaces');
    assert.equal(apiUrl('http://localhost:8080', 'auth/login'), 'http://localhost:8080/api/v1/auth/login');
    assert.equal(apiUrl('https://example.org/rg', '/workspaces/1/import'),
      'https://example.org/rg/api/v1/workspaces/1/import');
  });
});

describe('isLocalBackend and originPattern', () => {
  it('treats localhost and 127.0.0.1 on any port as local', () => {
    assert.equal(isLocalBackend('http://localhost:8080'), true);
    assert.equal(isLocalBackend('http://127.0.0.1:9000'), true);
    assert.equal(isLocalBackend('https://localhost'), true);
  });

  it('treats other hosts as remote', () => {
    assert.equal(isLocalBackend('http://192.168.1.20:8080'), false);
    assert.equal(isLocalBackend('https://rg.example.org'), false);
    assert.equal(isLocalBackend('http://localhost.example.org'), false);
  });

  it('builds a match pattern without the port', () => {
    assert.equal(originPattern('https://rg.example.org:8443/rg'), 'https://rg.example.org/*');
    assert.equal(originPattern('http://192.168.1.20:8080'), 'http://192.168.1.20/*');
  });
});

describe('isSendableUrl', () => {
  it('accepts http and https pages', () => {
    assert.equal(isSendableUrl('https://arxiv.org/abs/1706.03762'), true);
    assert.equal(isSendableUrl('http://localhost:5173/'), true);
    assert.equal(isSendableUrl('  https://example.org  '), true);
  });

  it('leaves out browser and local pages', () => {
    for (const url of ['chrome://extensions/', 'edge://settings', 'about:blank', 'chrome-extension://abc/popup.html',
      'file:///C:/notes.txt', 'view-source:https://example.org', 'data:text/html,hi', 'javascript:void(0)',
      'devtools://devtools/bundled/inspector.html']) {
      assert.equal(isSendableUrl(url), false, url);
    }
  });

  it('rejects missing, blank, too long or spaced URLs', () => {
    assert.equal(isSendableUrl(undefined), false);
    assert.equal(isSendableUrl(''), false);
    assert.equal(isSendableUrl('https://example.org/' + 'a'.repeat(2000)), false);
    assert.equal(isSendableUrl('https://example.org/a b'), false);
    assert.equal(isSendableUrl('not a url'), false);
  });
});

describe('cleanTitle', () => {
  it('collapses whitespace', () => {
    assert.equal(cleanTitle('  Attention   is\nall you need ', 'https://x.org'), 'Attention is all you need');
  });

  it('uses the URL when the title is blank', () => {
    assert.equal(cleanTitle('', 'https://x.org'), 'https://x.org');
    assert.equal(cleanTitle(undefined, 'https://x.org'), 'https://x.org');
    assert.equal(cleanTitle('   ', 'https://x.org'), 'https://x.org');
  });

  it('cuts long titles to the backend limit', () => {
    const title = cleanTitle('x'.repeat(800), 'https://x.org');
    assert.equal(title.length, MAX_TITLE_LENGTH);
    assert.ok(title.endsWith('...'));
  });
});

describe('filterTabs', () => {
  const tabs = [
    { id: 1, url: 'https://arxiv.org/abs/1', title: 'Paper one', favIconUrl: 'https://arxiv.org/favicon.ico' },
    { id: 2, url: 'chrome://newtab/', title: 'New Tab' },
    { id: 3, url: 'https://arxiv.org/abs/1', title: 'Paper one again' },
    { id: 4, url: 'about:blank', title: '' },
    { id: 5, url: 'https://github.com/org/repo', title: '' },
    { id: 6, url: 'file:///tmp/a.pdf', title: 'a.pdf' },
    { id: 7, url: 'edge://settings', title: 'Settings' },
    { id: 8, url: 'chrome-extension://abc/popup.html', title: 'Popup' },
    { id: 9, url: 'https://example.org/page', title: 'Page', favIconUrl: 'data:image/png;base64,AAA' },
    { id: 10, title: 'Loading' },
  ];

  it('keeps only sendable tabs and drops duplicate URLs, first one wins', () => {
    const result = filterTabs(tabs);
    assert.deepEqual(result.map((t) => t.id), [1, 5, 9]);
    assert.equal(result[0].title, 'Paper one');
  });

  it('fills in blank titles and only keeps http favicons', () => {
    const result = filterTabs(tabs);
    assert.equal(result[1].title, 'https://github.com/org/repo');
    assert.equal(result[0].favIconUrl, 'https://arxiv.org/favicon.ico');
    assert.equal(result[2].favIconUrl, null);
  });

  it('treats URLs that only differ in surrounding spaces as the same', () => {
    const result = filterTabs([
      { id: 1, url: 'https://x.org/a', title: 'A' },
      { id: 2, url: ' https://x.org/a ', title: 'A' },
    ]);
    assert.equal(result.length, 1);
  });

  it('keeps URLs that differ in query or fragment', () => {
    const result = filterTabs([
      { id: 1, url: 'https://x.org/a?page=1', title: 'A' },
      { id: 2, url: 'https://x.org/a?page=2', title: 'A' },
      { id: 3, url: 'https://x.org/a#methods', title: 'A' },
    ]);
    assert.equal(result.length, 3);
  });

  it('handles empty input', () => {
    assert.deepEqual(filterTabs([]), []);
    assert.deepEqual(filterTabs(undefined), []);
    assert.deepEqual(filterTabs([null]), []);
  });
});

describe('guessNodeType', () => {
  it('spots papers', () => {
    assert.equal(guessNodeType('https://arxiv.org/abs/1706.03762'), 'PAPER');
    assert.equal(guessNodeType('https://www.semanticscholar.org/paper/abc'), 'PAPER');
    assert.equal(guessNodeType('https://example.org/files/report.PDF'), 'PAPER');
    assert.equal(guessNodeType('https://doi.org/10.1000/182'), 'PAPER');
  });

  it('spots code', () => {
    assert.equal(guessNodeType('https://github.com/org/repo'), 'CODE');
    assert.equal(guessNodeType('https://gist.github.com/someone/1'), 'CODE');
  });

  it('spots datasets', () => {
    assert.equal(guessNodeType('https://huggingface.co/datasets/squad'), 'DATASET');
    assert.equal(guessNodeType('https://www.kaggle.com/datasets/user/data'), 'DATASET');
    assert.equal(guessNodeType('https://zenodo.org/records/123'), 'DATASET');
  });

  it('does not match look-alike hosts', () => {
    assert.equal(guessNodeType('https://notgithub.com/x'), 'PAGE');
    assert.equal(guessNodeType('https://huggingface.co/bert-base'), 'PAGE');
  });

  it('defaults to PAGE', () => {
    assert.equal(guessNodeType('https://en.wikipedia.org/wiki/Graph'), 'PAGE');
    assert.equal(guessNodeType('nonsense'), 'PAGE');
  });
});

describe('buildImportBody', () => {
  const makeTabs = (n) => Array.from({ length: n }, (_, i) => ({ id: i, url: `https://x.org/${i}`, title: `T${i}` }));

  it('maps tabs to import items with a guessed type', () => {
    const { body, left } = buildImportBody([
      { id: 1, url: 'https://arxiv.org/abs/1', title: 'Paper', favIconUrl: 'https://arxiv.org/f.ico' },
      { id: 2, url: 'https://example.org', title: '' },
    ]);
    assert.deepEqual(body, {
      items: [
        { url: 'https://arxiv.org/abs/1', title: 'Paper', type: 'PAPER' },
        { url: 'https://example.org', title: 'https://example.org', type: 'PAGE' },
      ],
    });
    assert.equal(left, 0);
  });

  it('adds topicId only when one is chosen', () => {
    assert.equal(buildImportBody(makeTabs(1), '').body.topicId, undefined);
    assert.equal(buildImportBody(makeTabs(1), null).body.topicId, undefined);
    assert.equal(buildImportBody(makeTabs(1), 'topic-1').body.topicId, 'topic-1');
  });

  it('caps the request at the backend limit and reports the rest', () => {
    const { body, left } = buildImportBody(makeTabs(MAX_IMPORT_ITEMS + 15));
    assert.equal(body.items.length, MAX_IMPORT_ITEMS);
    assert.equal(left, 15);
    assert.equal(body.items.at(-1).url, `https://x.org/${MAX_IMPORT_ITEMS - 1}`);
  });

  it('sends exactly the limit without leftovers', () => {
    const { body, left } = buildImportBody(makeTabs(MAX_IMPORT_ITEMS));
    assert.equal(body.items.length, MAX_IMPORT_ITEMS);
    assert.equal(left, 0);
  });

  it('handles no tabs', () => {
    assert.deepEqual(buildImportBody([]), { body: { items: [] }, left: 0 });
  });
});

describe('shouldRefresh', () => {
  it('refreshes once on 401 when a refresh token exists', () => {
    assert.equal(shouldRefresh(401, false, 'rt'), true);
  });

  it('does not refresh twice', () => {
    assert.equal(shouldRefresh(401, true, 'rt'), false);
  });

  it('does not refresh without a refresh token', () => {
    assert.equal(shouldRefresh(401, false, null), false);
    assert.equal(shouldRefresh(401, false, ''), false);
  });

  it('does not refresh on other statuses', () => {
    for (const status of [0, 200, 400, 403, 404, 500]) {
      assert.equal(shouldRefresh(status, false, 'rt'), false, String(status));
    }
  });
});

describe('writableWorkspaces and pickWorkspaceId', () => {
  const list = [
    { id: 'c', name: 'Zeta', myRole: 'EDITOR' },
    { id: 'a', name: 'Alpha', myRole: 'VIEWER' },
    { id: 'b', name: 'beta', myRole: 'OWNER' },
    { id: 'd', name: 'Gamma' },
  ];

  it('drops viewer workspaces and sorts by name', () => {
    assert.deepEqual(writableWorkspaces(list).map((w) => w.id), ['b', 'c']);
    assert.deepEqual(writableWorkspaces(undefined), []);
  });

  it('does not change the input array', () => {
    const copy = structuredClone(list);
    writableWorkspaces(list);
    assert.deepEqual(list, copy);
  });

  it('remembers the last workspace when it is still there', () => {
    const writable = writableWorkspaces(list);
    assert.equal(pickWorkspaceId(writable, 'c'), 'c');
  });

  it('falls back to the first one otherwise', () => {
    const writable = writableWorkspaces(list);
    assert.equal(pickWorkspaceId(writable, 'a'), 'b');
    assert.equal(pickWorkspaceId(writable, undefined), 'b');
    assert.equal(pickWorkspaceId([], 'b'), null);
  });
});

describe('errorMessage', () => {
  it('uses the message from the error body', () => {
    assert.equal(errorMessage(401, { status: 401, error: 'Unauthorized', message: 'Invalid email or password' }),
      'Invalid email or password');
  });

  it('adds field details', () => {
    const body = { status: 400, message: 'Validation failed', details: { 'items[0].url': 'must start with http://' } };
    assert.equal(errorMessage(400, body), 'Validation failed (items[0].url: must start with http://)');
  });

  it('ignores empty details', () => {
    assert.equal(errorMessage(400, { message: 'Bad', details: {} }), 'Bad');
  });

  it('uses details alone when there is no message', () => {
    assert.equal(errorMessage(400, { details: { email: 'must not be blank' } }), 'email: must not be blank');
  });

  it('explains network failures', () => {
    assert.match(errorMessage(0, null), /Could not reach the backend/);
  });

  it('falls back by status when the body is not the error format', () => {
    assert.match(errorMessage(401, null), /email or password/);
    assert.match(errorMessage(403, {}), /access/);
    assert.match(errorMessage(404, 'not json'), /Not found/);
    assert.match(errorMessage(502, null), /HTTP 502/);
    assert.match(errorMessage(418, null), /HTTP 418/);
  });
});

describe('sendLabel', () => {
  it('counts tabs', () => {
    assert.equal(sendLabel(0), 'Nothing selected');
    assert.equal(sendLabel(1), 'Send 1 tab');
    assert.equal(sendLabel(7), 'Send 7 tabs');
  });

  it('shows the capped number', () => {
    assert.equal(sendLabel(250), `Send ${MAX_IMPORT_ITEMS} tabs`);
  });
});

describe('resultLine', () => {
  it('reports created and skipped', () => {
    const response = { created: [{}, {}, {}, {}, {}], skipped: ['a', 'b'] };
    assert.equal(resultLine(response), 'Added 5, skipped 2 already on the map');
  });

  it('leaves out skipped when nothing was skipped', () => {
    assert.equal(resultLine({ created: [{}], skipped: [] }), 'Added 1');
  });

  it('mentions tabs over the limit', () => {
    assert.equal(resultLine({ created: [{}], skipped: [] }, 3), 'Added 1. 3 more not sent (limit is 200 at a time)');
  });

  it('copes with a missing body', () => {
    assert.equal(resultLine(undefined), 'Added 0');
  });
});
