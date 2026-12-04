import {
  DEFAULT_BASE_URL,
  buildImportBody,
  apiUrl,
  errorMessage,
  filterTabs,
  isLocalBackend,
  normalizeBaseUrl,
  originPattern,
  pickWorkspaceId,
  resultLine,
  sendLabel,
  shouldRefresh,
  writableWorkspaces,
} from './lib.js';

const $ = (id) => document.getElementById(id);

const state = {
  auth: null, // { baseUrl, accessToken, refreshToken, email }
  tabs: [],
  selected: new Set(),
  lastTopics: {},
};

class SignedOutError extends Error {}

// ---- storage

const storage = chrome.storage.local;

async function saveAuth(auth) {
  state.auth = auth;
  await storage.set({ auth });
}

// ---- network

async function rawFetch(baseUrl, path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let response;
  try {
    response = await fetch(apiUrl(baseUrl, path), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, data: null };
  }
  let data = null;
  if ((response.headers.get('content-type') || '').includes('json')) {
    data = await response.json().catch(() => null);
  }
  return { ok: response.ok, status: response.status, data };
}

// The backend rotates refresh tokens, so parallel requests that hit 401 must share one refresh call.
let refreshing = null;

function refreshTokens() {
  if (!refreshing) {
    refreshing = (async () => {
      const { baseUrl, refreshToken } = state.auth;
      const res = await rawFetch(baseUrl, '/auth/refresh', { method: 'POST', body: { refreshToken } });
      if (!res.ok || !res.data?.accessToken) {
        return false;
      }
      await saveAuth({ ...state.auth, accessToken: res.data.accessToken, refreshToken: res.data.refreshToken });
      return true;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function api(path, options = {}) {
  let retried = false;
  for (;;) {
    const res = await rawFetch(state.auth.baseUrl, path, { ...options, token: state.auth.accessToken });
    if (shouldRefresh(res.status, retried, state.auth.refreshToken)) {
      retried = true;
      if (await refreshTokens()) {
        continue;
      }
    }
    if (res.status === 401) {
      await signOut('Your session has expired. Please sign in again.');
      throw new SignedOutError();
    }
    if (!res.ok) {
      throw new Error(errorMessage(res.status, res.data));
    }
    return res.data;
  }
}

// ---- views

function showView(name) {
  for (const view of ['login', 'main', 'loading']) {
    $(`view-${view}`).hidden = view !== name;
  }
  $('who').hidden = name !== 'main';
}

function showMessage(element, text, kind) {
  element.textContent = text;
  element.className = `message${kind ? ' ' + kind : ''}`;
  element.hidden = !text;
}

async function showLogin(message) {
  const { baseUrl, email } = await storage.get(['baseUrl', 'email']);
  $('base-url').value = baseUrl || DEFAULT_BASE_URL;
  if (email && !$('email').value) {
    $('email').value = email;
  }
  $('password').value = '';
  showMessage($('login-error'), message || '', 'error');
  showView('login');
  ($('email').value ? $('password') : $('email')).focus();
}

async function showMain() {
  $('who-email').textContent = state.auth.email || '';
  $('who-email').title = `${state.auth.email || ''} on ${state.auth.baseUrl}`;
  showMessage($('main-message'), '');
  showView('main');
  await loadTabs();
  try {
    await loadWorkspaces();
  } catch (error) {
    if (!(error instanceof SignedOutError)) {
      showMessage($('main-message'), error.message, 'error');
    }
  }
  updateSendButton();
}

async function signOut(message) {
  state.auth = null;
  await storage.remove('auth');
  await showLogin(message);
}

// ---- tabs

async function loadTabs() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  state.tabs = filterTabs(tabs);
  state.selected = new Set(state.tabs.map((tab) => tab.url));
  renderTabs();
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function renderTabs() {
  const list = $('tabs');
  list.replaceChildren();
  for (const tab of state.tabs) {
    const item = document.createElement('li');
    item.className = 'tab';
    const label = document.createElement('label');
    label.title = tab.url;

    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = state.selected.has(tab.url);
    box.addEventListener('change', () => {
      if (box.checked) {
        state.selected.add(tab.url);
      } else {
        state.selected.delete(tab.url);
      }
      updateSendButton();
    });

    let icon;
    if (tab.favIconUrl) {
      icon = document.createElement('img');
      icon.src = tab.favIconUrl;
      icon.alt = '';
      icon.addEventListener('error', () => icon.replaceWith(placeholderIcon()));
    } else {
      icon = placeholderIcon();
    }

    const text = document.createElement('span');
    text.className = 'tab-text';
    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title;
    const host = document.createElement('span');
    host.className = 'tab-host';
    host.textContent = hostOf(tab.url);
    text.append(title, host);

    label.append(box, icon, text);
    item.append(label);
    list.append(item);
  }
  list.hidden = state.tabs.length === 0;
  $('no-tabs').hidden = state.tabs.length > 0;
  updateSendButton();
}

function placeholderIcon() {
  const span = document.createElement('span');
  span.className = 'no-icon';
  return span;
}

function selectedTabs() {
  return state.tabs.filter((tab) => state.selected.has(tab.url));
}

function setAll(checked) {
  state.selected = new Set(checked ? state.tabs.map((tab) => tab.url) : []);
  for (const box of $('tabs').querySelectorAll('input[type="checkbox"]')) {
    box.checked = checked;
  }
  updateSendButton();
}

function updateSendButton() {
  const count = state.selected.size;
  const total = state.tabs.length;
  $('tab-count').textContent = `${count} of ${total} ${total === 1 ? 'tab' : 'tabs'} selected`;
  $('send').textContent = sendLabel(count);
  $('send').disabled = count === 0 || !$('workspace').value;
}

// ---- workspaces and topics

function fillSelect(select, options, selectedValue) {
  select.replaceChildren(...options.map(([value, text]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = text;
    return option;
  }));
  select.value = selectedValue ?? '';
}

async function loadWorkspaces() {
  const [all, stored] = await Promise.all([api('/workspaces'), storage.get(['lastWorkspaceId', 'lastTopics'])]);
  state.lastTopics = stored.lastTopics || {};
  const workspaces = writableWorkspaces(all);
  const select = $('workspace');
  if (workspaces.length === 0) {
    fillSelect(select, [['', 'No workspace you can edit']], '');
    select.disabled = true;
    fillSelect($('topic'), [['', 'No topic']], '');
    $('topic').disabled = true;
    showMessage($('main-message'), 'Create a workspace in the web app first, or ask for editor access to one.');
    return;
  }
  select.disabled = false;
  const chosen = pickWorkspaceId(workspaces, stored.lastWorkspaceId);
  fillSelect(select, workspaces.map((ws) => [ws.id, ws.name]), chosen);
  await loadTopics(chosen);
}

async function loadTopics(workspaceId) {
  const select = $('topic');
  select.disabled = true;
  fillSelect(select, [['', 'No topic']], '');
  const topics = await api(`/workspaces/${encodeURIComponent(workspaceId)}/topics`);
  const sorted = [...(topics || [])].sort((a, b) => a.name.localeCompare(b.name));
  const remembered = state.lastTopics[workspaceId];
  const chosen = sorted.some((topic) => topic.id === remembered) ? remembered : '';
  fillSelect(select, [['', 'No topic'], ...sorted.map((topic) => [topic.id, topic.name])], chosen);
  select.disabled = false;
}

// ---- event handlers

async function onLogin(event) {
  event.preventDefault();
  const error = $('login-error');
  showMessage(error, '');

  let baseUrl;
  try {
    baseUrl = normalizeBaseUrl($('base-url').value);
  } catch (e) {
    showMessage(error, e.message, 'error');
    return;
  }
  const email = $('email').value.trim();
  const password = $('password').value;
  if (!email || !password) {
    showMessage(error, 'Enter your email and password', 'error');
    return;
  }
  // Saved first because the permission prompt below can close the popup on some systems.
  storage.set({ baseUrl, email });

  if (!isLocalBackend(baseUrl)) {
    // Must run before any other await so Chrome still sees the click as a user gesture.
    const granted = await chrome.permissions.request({ origins: [originPattern(baseUrl)] }).catch(() => false);
    if (!granted) {
      showMessage(error, `The extension needs access to ${new URL(baseUrl).host} to talk to the backend.`, 'error');
      return;
    }
  }

  const button = $('login-button');
  button.disabled = true;
  button.textContent = 'Signing in...';
  try {
    const res = await rawFetch(baseUrl, '/auth/login', { method: 'POST', body: { email, password } });
    if (!res.ok || !res.data?.accessToken) {
      showMessage(error, res.ok ? 'Unexpected answer from the backend' : errorMessage(res.status, res.data), 'error');
      return;
    }
    $('password').value = '';
    await saveAuth({
      baseUrl,
      accessToken: res.data.accessToken,
      refreshToken: res.data.refreshToken,
      email: res.data.user?.email || email,
    });
    await showMain();
  } finally {
    button.disabled = false;
    button.textContent = 'Sign in';
  }
}

async function onWorkspaceChange() {
  const workspaceId = $('workspace').value;
  storage.set({ lastWorkspaceId: workspaceId });
  showMessage($('main-message'), '');
  updateSendButton();
  try {
    await loadTopics(workspaceId);
  } catch (error) {
    if (!(error instanceof SignedOutError)) {
      showMessage($('main-message'), error.message, 'error');
    }
  }
}

function onTopicChange() {
  state.lastTopics[$('workspace').value] = $('topic').value;
  storage.set({ lastTopics: state.lastTopics });
}

async function onSend() {
  const workspaceId = $('workspace').value;
  const tabs = selectedTabs();
  if (!workspaceId || tabs.length === 0) {
    return;
  }
  const { body, left } = buildImportBody(tabs, $('topic').value || null);
  const button = $('send');
  const message = $('main-message');
  button.disabled = true;
  button.textContent = 'Sending...';
  showMessage(message, '');
  try {
    const response = await api(`/workspaces/${encodeURIComponent(workspaceId)}/import`, { method: 'POST', body });
    showMessage(message, resultLine(response, left), 'success');
  } catch (error) {
    if (!(error instanceof SignedOutError)) {
      showMessage(message, error.message, 'error');
    }
  } finally {
    if (state.auth) {
      updateSendButton();
    }
  }
}

// ---- start

async function init() {
  $('login-form').addEventListener('submit', onLogin);
  $('sign-out').addEventListener('click', () => signOut());
  $('select-all').addEventListener('click', () => setAll(true));
  $('select-none').addEventListener('click', () => setAll(false));
  $('workspace').addEventListener('change', onWorkspaceChange);
  $('topic').addEventListener('change', onTopicChange);
  $('send').addEventListener('click', onSend);

  const { auth } = await storage.get('auth');
  if (auth?.accessToken && auth.baseUrl) {
    state.auth = auth;
    await showMain();
  } else {
    await showLogin();
  }
}

init().catch((error) => {
  showView('login');
  showMessage($('login-error'), error.message || String(error), 'error');
});
