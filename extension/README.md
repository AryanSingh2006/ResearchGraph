# ResearchGraph Chrome extension

A small Manifest V3 extension that sends the open tabs of the current Chrome window to a
ResearchGraph workspace. Each tab becomes a node on the map. It uses the bulk import endpoint
(`POST /api/v1/workspaces/{id}/import`), so tabs whose URL is already on the map are skipped.

Plain JavaScript modules, no build step and no npm packages.

## Before you start

The backend must be running and reachable from the browser, by default at
`http://localhost:8080` (for example with `docker compose up` from the repository root, or
`./mvnw spring-boot:run` in `backend/`). You also need an account and at least one workspace
where you are owner or editor. Viewers cannot add nodes, so those workspaces are not listed.

## Load it unpacked

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this `extension/` folder.
4. Pin "ResearchGraph" from the puzzle piece menu so the icon stays in the toolbar.

After changing any file, press the reload button on the extension card.

## Sign in

Click the toolbar icon. Fill in:

- **Backend address**: `http://localhost:8080` by default. You can paste it with or without
  `http://` and with or without `/api/v1`.
- **Email** and **password** of your ResearchGraph account.

`localhost` and `127.0.0.1` work out of the box. For any other address Chrome asks once for
permission to reach that host; the extension only asks for it when you sign in to such a backend.

The access and refresh tokens are kept in `chrome.storage.local`. When the access token runs out
the popup refreshes it once; if that fails too you are signed out and asked to sign in again.
**Sign out** in the header removes the tokens.

## Send tabs

1. Pick a workspace (the last one used is remembered) and optionally a topic.
2. The list shows the web pages open in this window, all checked. Browser pages
   (`chrome://`, `edge://`, `about:`, `chrome-extension://`, `file://`) and repeated URLs are left out.
   Use **All** / **None** or the checkboxes to change the selection.
3. Click **Send N tabs**. The result line says how many nodes were added and how many were
   skipped because they were already on the map.

At most 200 tabs are sent per click, which is the backend limit. The node type is guessed from the
URL (arXiv, DOI and PDF links become papers, GitHub links code, Hugging Face and Kaggle dataset
pages datasets, everything else pages); it can be changed on the map afterwards.

## Tests

The logic that does not need Chrome (tab filtering, de-duplication, building the import body,
address normalising, the refresh rule, error messages) lives in `lib.js` and is tested with
Node's built-in test runner (Node 20 or newer):

```
node --test extension/
```

## Files

| File | What it does |
| --- | --- |
| `manifest.json` | Manifest V3: `tabs` and `storage` permissions, localhost host permissions, popup action |
| `popup.html`, `popup.css` | The popup, light and dark theme follow the system setting |
| `popup.js` | Sign in, token refresh, workspace and topic pickers, tab list, sending |
| `lib.js` | Pure helpers used by the popup |
| `lib.test.js` | Tests for `lib.js` |
| `icons/` | Toolbar icons |
| `package.json` | Only marks the folder as ES modules for Node, there are no dependencies |

## Troubleshooting

- **"Could not reach the backend"**: the backend is not running or the address is wrong. Open
  `<address>/swagger-ui.html` in a tab to check.
- **"Not found. Check the backend address"**: the address points at something that is not the
  ResearchGraph API, for example the web app on port 5173 instead of the backend on 8080.
- **No workspaces listed**: create one in the web app, or ask the owner to make you an editor.
