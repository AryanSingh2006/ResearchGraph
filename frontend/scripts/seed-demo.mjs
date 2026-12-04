// Fills a local dev backend with a small dropout study, used for the map picture on the sign-in page.
// Usage: node scripts/seed-demo.mjs [http://localhost:8080]
// Prints the workspace id and a share token. Local test account only.

const base = (process.argv[2] ?? 'http://localhost:8080') + '/api/v1';
const account = { email: 'demo-map@researchgraph.test', password: 'demo-map-password-1', displayName: 'Demo map' };

async function call(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : null;
}

let tokens;
try {
  tokens = await call('POST', '/auth/register', account);
} catch {
  tokens = await call('POST', '/auth/login', { email: account.email, password: account.password });
}
const t = tokens.accessToken;

const ws = await call('POST', '/workspaces', {
  name: 'Dropout in small networks',
  description: 'Does dropout still help when the network and the dataset are small?',
}, t);
const w = `/workspaces/${ws.id}`;

const reg = await call('POST', `${w}/topics`, { name: 'Regularisation', color: '#5e9cf2' }, t);
const rep = await call('POST', `${w}/topics`, { name: 'Reproduction', color: '#4cb782' }, t);

const n = {};
const add = async (key, body) => { n[key] = await call('POST', `${w}/nodes`, body, t); };
await add('q', { type: 'QUESTION', title: 'Does dropout prevent overfitting in small networks?', importance: 5, posX: 0, posY: 270 });
await add('drop', { posX: 330, posY: 20, type: 'PAPER', title: 'Dropout: a simple way to prevent overfitting', url: 'https://jmlr.org/papers/v15/srivastava14a.html', importance: 5, topicId: reg.id,
  summary: 'Randomly drops units while training so they cannot co-adapt. Large gains on vision and speech benchmarks.' });
await add('bn', { posX: 630, posY: 20, type: 'PAPER', title: 'Batch normalization reduces the need for dropout', importance: 3, topicId: reg.id });
await add('wd', { posX: 630, posY: 150, type: 'NOTE', title: 'Weight decay alone closes half the gap', importance: 2, topicId: reg.id });
await add('moons', { posX: 630, posY: 400, type: 'DATASET', title: 'Two moons, 300 points, noise 0.25', importance: 3, topicId: rep.id });
await add('code', { posX: 330, posY: 400, type: 'CODE', title: 'train_mlp.py', importance: 3, topicId: rep.id });
await add('res', { posX: 330, posY: 530, type: 'RESULT', title: 'Test accuracy 0.91 with p = 0.5, 0.86 without', importance: 4, topicId: rep.id });

const link = (a, b, type, label) => call('POST', `${w}/edges`, { sourceId: n[a].id, targetId: n[b].id, type, label }, t);
await link('drop', 'q', 'SUPPORTS', 'supports');
await link('bn', 'drop', 'CONTRADICTS', 'questions');
await link('wd', 'drop', 'RELATED', 'compares');
await link('code', 'moons', 'USES', 'uses');
await link('code', 'res', 'PRODUCES', 'produces');
await link('res', 'q', 'ANSWERS', 'answers');

const share = await call('POST', `${w}/share-links`, { expiresInDays: 365 }, t);
console.log(JSON.stringify({ workspaceId: ws.id, shareToken: share.token }));
