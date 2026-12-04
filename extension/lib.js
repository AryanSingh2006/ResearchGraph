// Pure helpers for the popup. Nothing in here touches chrome.* or the network,
// so it can be tested with `node --test extension/`.

export const DEFAULT_BASE_URL = 'http://localhost:8080';
export const API_PREFIX = '/api/v1';
export const MAX_IMPORT_ITEMS = 200;
export const MAX_TITLE_LENGTH = 500;
export const MAX_URL_LENGTH = 2000;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);

/**
 * Turns whatever the user typed into "scheme://host[:port][/path]" without a trailing slash
 * or a trailing /api/v1. Throws an Error with a readable message when it is not usable.
 */
export function normalizeBaseUrl(input) {
  let value = String(input ?? '').trim();
  if (!value) {
    return DEFAULT_BASE_URL;
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    value = 'http://' + value;
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Backend address is not a valid URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Backend address must start with http:// or https://');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Backend address must not contain a user name or password');
  }
  let path = parsed.pathname.replace(/\/+$/, '');
  if (path.toLowerCase().endsWith(API_PREFIX)) {
    path = path.slice(0, -API_PREFIX.length);
  }
  return parsed.origin + path;
}

export function apiUrl(baseUrl, path) {
  return baseUrl + API_PREFIX + (path.startsWith('/') ? path : '/' + path);
}

/** localhost and 127.0.0.1 are covered by host_permissions; anything else needs a runtime grant. */
export function isLocalBackend(baseUrl) {
  return LOCAL_HOSTS.has(new URL(baseUrl).hostname);
}

/** Match pattern for chrome.permissions.request. Match patterns never carry a port. */
export function originPattern(baseUrl) {
  const { protocol, hostname } = new URL(baseUrl);
  return `${protocol}//${hostname}/*`;
}

/** The backend only accepts http(s) URLs, which also rules out chrome://, about:, file:// and so on. */
export function isSendableUrl(url) {
  if (typeof url !== 'string') {
    return false;
  }
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || /\s/.test(trimmed)) {
    return false;
  }
  try {
    const { protocol } = new URL(trimmed);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function cleanTitle(title, url) {
  const text = String(title ?? '').replace(/\s+/g, ' ').trim() || url;
  return text.length > MAX_TITLE_LENGTH ? text.slice(0, MAX_TITLE_LENGTH - 3) + '...' : text;
}

/**
 * Keeps tabs that can be sent and drops repeated URLs (first one wins, in tab order).
 * Returns plain objects so the popup does not hold on to chrome Tab objects.
 */
export function filterTabs(tabs) {
  const seen = new Set();
  const result = [];
  for (const tab of tabs ?? []) {
    if (!tab || !isSendableUrl(tab.url)) {
      continue;
    }
    const url = tab.url.trim();
    if (seen.has(url)) {
      continue;
    }
    seen.add(url);
    result.push({
      id: tab.id,
      url,
      title: cleanTitle(tab.title, url),
      favIconUrl: isSendableUrl(tab.favIconUrl) ? tab.favIconUrl : null,
    });
  }
  return result;
}

const PAPER_HOSTS = ['arxiv.org', 'doi.org', 'openreview.net', 'aclanthology.org', 'semanticscholar.org',
  'dl.acm.org', 'ieeexplore.ieee.org', 'link.springer.com', 'sciencedirect.com', 'pubmed.ncbi.nlm.nih.gov',
  'biorxiv.org', 'medrxiv.org', 'papers.nips.cc', 'proceedings.mlr.press'];
const CODE_HOSTS = ['github.com', 'gitlab.com', 'bitbucket.org', 'colab.research.google.com'];

function hostMatches(hostname, hosts) {
  return hosts.some((host) => hostname === host || hostname.endsWith('.' + host));
}

/** Best guess at the node type from the URL alone. The backend treats a missing type as PAGE. */
export function guessNodeType(url) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return 'PAGE';
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();
  if ((host === 'huggingface.co' && path.startsWith('/datasets/'))
      || (hostMatches(host, ['kaggle.com']) && path.startsWith('/datasets/'))
      || hostMatches(host, ['zenodo.org', 'data.gov'])) {
    return 'DATASET';
  }
  if (hostMatches(host, PAPER_HOSTS) || path.endsWith('.pdf')) {
    return 'PAPER';
  }
  if (hostMatches(host, CODE_HOSTS)) {
    return 'CODE';
  }
  return 'PAGE';
}

/**
 * Builds the body for POST /workspaces/{id}/import from the selected tabs.
 * Only the first MAX_IMPORT_ITEMS are sent; `left` says how many did not fit.
 */
export function buildImportBody(tabs, topicId) {
  const list = tabs ?? [];
  const items = list.slice(0, MAX_IMPORT_ITEMS).map((tab) => ({
    url: tab.url,
    title: cleanTitle(tab.title, tab.url),
    type: guessNodeType(tab.url),
  }));
  const body = { items };
  if (topicId) {
    body.topicId = topicId;
  }
  return { body, left: Math.max(0, list.length - MAX_IMPORT_ITEMS) };
}

/** Refresh exactly once, only on 401, and only when there is a refresh token to use. */
export function shouldRefresh(status, alreadyRetried, refreshToken) {
  return status === 401 && !alreadyRetried && Boolean(refreshToken);
}

/** Workspaces the user can add nodes to, sorted by name. */
export function writableWorkspaces(workspaces) {
  return (workspaces ?? [])
    .filter((ws) => ws && ws.myRole && ws.myRole !== 'VIEWER')
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

export function pickWorkspaceId(workspaces, lastId) {
  if (!workspaces?.length) {
    return null;
  }
  return workspaces.some((ws) => ws.id === lastId) ? lastId : workspaces[0].id;
}

/** Message for a failed request, using the backend error body {status, error, message, details} when present. */
export function errorMessage(status, body) {
  if (status === 0) {
    return 'Could not reach the backend. Is it running, and is the address right?';
  }
  const message = body && typeof body.message === 'string' ? body.message.trim() : '';
  const details = body && body.details && typeof body.details === 'object'
    ? Object.entries(body.details).map(([field, text]) => `${field}: ${text}`)
    : [];
  if (message && details.length) {
    return `${message} (${details.join('; ')})`;
  }
  if (message) {
    return message;
  }
  if (details.length) {
    return details.join('; ');
  }
  if (status === 401) {
    return 'Wrong email or password, or the session has expired';
  }
  if (status === 403) {
    return 'You do not have access to this workspace';
  }
  if (status === 404) {
    return 'Not found. Check the backend address';
  }
  if (status >= 500) {
    return `The backend failed (HTTP ${status})`;
  }
  return `Request failed (HTTP ${status})`;
}

export function sendLabel(count) {
  if (count === 0) {
    return 'Nothing selected';
  }
  const shown = Math.min(count, MAX_IMPORT_ITEMS);
  return `Send ${shown} ${shown === 1 ? 'tab' : 'tabs'}`;
}

export function resultLine(response, left = 0) {
  const created = response?.created?.length ?? 0;
  const skipped = response?.skipped?.length ?? 0;
  let line = `Added ${created}`;
  if (skipped) {
    line += `, skipped ${skipped} already on the map`;
  }
  if (left) {
    line += `. ${left} more not sent (limit is ${MAX_IMPORT_ITEMS} at a time)`;
  }
  return line;
}
