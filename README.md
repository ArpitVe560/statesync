# StateSync Web: websites that resume themselves

StateSync restores your exact working state after you switch devices, lose the internet, close or crash the browser, or come back days later: widget layout, half-typed text, selected widget, cursor, scroll position, workflow stage and unfinished calculations.

## Quick start (Windows, macOS or Linux)

You need [Node.js](https://nodejs.org) 22.12 or newer.

```powershell
npm install
npm run demo
```

Open http://localhost:4000. `npm run demo` builds the app and starts it with its own local MongoDB, so nothing else has to be installed. The first run downloads MongoDB, which is large and can take several minutes. Data is kept in `.demo-data/`. Press `Ctrl+C` to stop.

## Features

| Area | What you get |
|---|---|
| Accounts | Register, sign in, sign out, JWT, protected pages. Passwords are stored only as bcrypt hashes. |
| Dashboard | Welcome, resume card, recent workspaces, last active sessions, sync status, device information, create and delete. |
| Editor | Text, note, calculator, chart, task list and progress widgets. Add, rename, recolor, duplicate, remove (with undo), drag and resize by mouse, touch or keyboard. Workflow stages: Plan, Build, Review, Ship. |
| Automatic saving | No Save button. Every change is written to the browser at once and uploaded after a short pause. |
| Offline | Works with no connection. Changes are queued in IndexedDB and uploaded on reconnect. The built app opens offline (service worker, PWA). |
| Sync | Live updates between devices over Socket.IO, connected-device list, timeline of what happened. |
| Conflicts | Detected by version number and merged field by field. Real overlaps wait for your choice, or keep both as two workspaces. |
| Recovery | "Welcome back" screen with last workspace, time, device, stage, unsaved and queued changes, and a Resume work button. |
| Interface | Light, dark and system themes. Works on desktop, tablet and phone. |

## How it works

```
 Browser (React)                                        Server (Node + Express)
 ┌────────────────────────────┐                        ┌──────────────────────────┐
 │ Pages and editor           │                        │ REST API  /api/*         │
 │        │ zustand           │                        │   auth, workspaces,      │
 │        ▼                   │   PUT with baseVersion │   sessions               │
 │ IndexedDB (Dexie)          │ ─────────────────────► │ Socket.IO                │
 │   workspaces, queue,       │ ◄───────────────────── │   live updates, presence │
 │   timeline                 │   200, or 409 + copy   │            │             │
 │        ▲                   │                        │            ▼             │
 │ Sync core (merge, retry) ──┼── also used by the     │         MongoDB          │
 │ Service worker             │   service worker       └──────────────────────────┘
 └────────────────────────────┘
```

1. A keystroke goes into IndexedDB immediately. The browser's copy is the working copy.
2. After a 0.7 second pause (3 seconds at most) the workspace is uploaded with the version it was based on.
3. The server accepts it only if that version is still current. Otherwise it returns its own copy (409) and changes nothing.
4. The browser runs a three-way merge of the last shared version, yours and theirs.
   - Changed on one side only: taken automatically.
   - Changed differently on both sides: a conflict. Both versions are kept until you choose.
   - Text boxes merge as a whole field. Widgets, tasks and chart rows merge one by one.
5. Cursor, selection, scroll and open panel are saved per device, so another device can resume there. They never cause conflicts.

Two safety nets: a change is also noted synchronously until IndexedDB confirms it (so a refresh in the same instant loses nothing), and an upload whose reply got lost is repeated unchanged, so it is not mistaken for a conflict.

## Folder structure

```
statesync/
├─ server/
│  ├─ src/
│  │  ├─ index.js            start up
│  │  ├─ app.js              Express app, security headers, serves the built client
│  │  ├─ routes/             auth.js, workspaces.js, sessions.js
│  │  ├─ socket.js           Socket.IO rooms and presence
│  │  ├─ models.js           Mongoose models and indexes
│  │  ├─ validate.js         request validation (zod)
│  │  └─ auth.js, errors.js, config.js
│  ├─ scripts/demo.js        run without installing MongoDB
│  └─ test/api.test.js
├─ client/
│  ├─ src/
│  │  ├─ pages/              landing, auth, dashboard, editor, recovery, conflicts, settings
│  │  ├─ editor/             canvas, widget frame, inspector, widgets/
│  │  ├─ sync/               core.ts (no UI), engine.ts (network), resume.ts
│  │  ├─ store/              zustand stores
│  │  ├─ lib/                merge, IndexedDB, API client, helpers
│  │  ├─ components/         shared interface parts
│  │  └─ sw.ts               service worker
│  └─ test/sync.test.ts
├─ e2e/scenarios.mjs         the five scenarios in a real browser
└─ docker-compose.yml        optional MongoDB
```

Stack: React, Vite, TypeScript, Tailwind, Lucide, React Router, Zustand, Dexie, Workbox · Node, Express, Mongoose, Socket.IO, JWT.

## Running with your own database

Pick one MongoDB:

- **Docker Desktop:** `docker compose up -d`
- **MongoDB Community Server** installed locally: the default address already matches.
- **MongoDB Atlas:** copy your connection string into `MONGODB_URI`.

Create the settings file (PowerShell: `copy server\.env.example server\.env`, macOS or Linux: `cp server/.env.example server/.env`) and set `JWT_SECRET`. This prints a good one:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then:

| Command | Result |
|---|---|
| `npm run dev` | Development with reload: http://localhost:5173 (API on 4000) |
| `npm run build` then `npm start` | Production build: http://localhost:4000 |

Collections and indexes are created automatically on first start.

### Environment variables (`server/.env`)

| Name | Default | Meaning |
|---|---|---|
| `JWT_SECRET` | none, required | Signs sign-in tokens. At least 16 characters. |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/statesync` | Database address |
| `PORT` | `4000` | Server port. `npm run dev` expects 4000. |
| `JWT_EXPIRES` | `30d` | How long a sign-in lasts |

## API

All bodies are JSON. Everything except register, login and health needs `Authorization: Bearer <token>`. Errors look like `{ "error": "message" }`.

### Accounts

| Method and path | Body | Reply |
|---|---|---|
| `POST /api/auth/register` | `{name, email, password}` (password 8 to 72) | `201 {token, user}`, `409` if the email exists |
| `POST /api/auth/login` | `{email, password}` | `{token, user}`, `401` |
| `GET /api/auth/me` | | `{user}` |
| `PATCH /api/auth/me` | `{name}` | `{user}` |

Register and login are limited to 100 attempts per 15 minutes.

### Workspaces

A workspace reply is `{id, doc: {title, stage, widgets}, version, updatedAt, lastPush, lastDevice}`.

| Method and path | Body | Reply |
|---|---|---|
| `GET /api/workspaces` | | `{items: [{id, version}], deleted: [id]}` |
| `GET /api/workspaces/:id` | | workspace, `404`, `410` if deleted |
| `PUT /api/workspaces/:id` | `{baseVersion, doc, pushId, deviceId, deviceName, ops: [{id, text, at}]}` | workspace. `baseVersion: 0` creates. `409 {error, current}` if out of date. |
| `DELETE /api/workspaces/:id` | | `{ok: true}` |
| `GET /api/workspaces/:id/log` | | latest 100 changes: `{entries: [{id, text, version, at, deviceId, device}]}` |

`stage` is `plan`, `build`, `review` or `ship`. A widget is `{id, type, title, color, pos: [x, y], size: [w, h], data}`. A workspace holds up to 100 widgets.

### Device sessions

| Method and path | Body | Reply |
|---|---|---|
| `GET /api/sessions?workspaceId=` | | `{sessions}` (the filter is optional) |
| `PUT /api/sessions` | `{workspaceId, deviceId, deviceName, deviceKind, lastActiveAt, workflowStage, syncStatus, pending, view}` | `{ok: true}` |
| `DELETE /api/sessions/:deviceId` | | forgets that device |

`GET /api/health` returns `{ok: true}`.

### Socket.IO

Connect to the same address with `auth: {token}`. Each account has a private room.

| Event | Direction | Data |
|---|---|---|
| `presence` | to server | `{id, name, kind, wid, selected}` |
| `presence` | to client | list of connected devices |
| `workspace:updated` | to client | workspace |
| `workspace:deleted` | to client | `{id}` |

### Data models

| Model | Fields |
|---|---|
| User | name, email (unique), passwordHash |
| Workspace | ownerId, title, state `{stage, widgets}`, version, lastPush, lastDevice, deletedAt, createdAt, updatedAt |
| Session | userId, workspaceId, deviceId, deviceName, deviceKind, lastActiveAt, workflowStage, syncStatus, pending, view |
| ChangeLog | userId, workspaceId, deviceId, deviceName, operation, version, timestamp |

## Demonstrating the five scenarios

Start with `npm run demo`. For two "devices" use two different browsers (for example Chrome and Edge), or one normal and one private window. Two tabs in the same browser count as one device. Name them in **Settings → Device name** (Laptop A, Tablet B).

**1. Normal state recovery**
1. Create an account, then a workspace.
2. Add a Text widget, a Task list and a Calculator. Type in them, leave a task half typed, drag and resize.
3. Press `F5`. Layout, text, draft, calculation, selection and cursor return.

**2. Offline recovery**
1. Disconnect: stop the server with `Ctrl+C`, or use DevTools → Network → Offline.
2. Keep editing. The status shows **Offline** and counts waiting changes.
3. Refresh, or close the tab and open http://localhost:4000 again. Your changes are still there.
4. Reconnect (start `npm run demo` again). The changes upload. Click the status pill to see the timeline.

**3. Cross-device recovery**
1. In the second browser, sign in with the same account. The Welcome back screen appears. Press **Resume work**.
2. Type in either browser and watch it appear in the other.

**4. Conflict resolution**
1. In browser A click the status pill, then **Go offline**.
2. Edit the same Text widget differently in A and in B. Also change the stage in B and add a widget in A.
3. In A press **Reconnect**. The conflict screen shows both versions of the text. The stage change and new widget are combined automatically.
4. Choose a version and press **Apply choices**. Both browsers now match.

**5. Workflow recovery**
1. Move a workspace to **Review** or **Ship**.
2. Close the whole browser. Open http://localhost:4000.
3. The Welcome back screen shows the stage. Press **Resume work**.

### Using a real tablet or phone

Put it on the same Wi-Fi, find the laptop's address with `ipconfig`, and open `http://<that address>:4000` (allow Node.js if Windows Firewall asks). Sync, recovery and the **Go offline** button work. Opening the app with no network needs https or localhost.

## Tests

| Command | Checks |
|---|---|
| `npm test` | Merge, reconcile and calculator unit tests, then API tests against a real MongoDB (downloaded on first run) |
| `npm run e2e` | The five scenarios in a real browser. First run `npx playwright install chromium` once, and keep `npm run demo` running in another terminal. |

## Limitations

- Changes made offline on one device reach other devices only after that device reconnects.
- The service worker (opening the app with no network) needs the built app (`npm run demo`, or build and start) on localhost or https. It is not active in `npm run dev`.
- Background Sync (uploading after the tab is closed) exists only in Chromium browsers. Others upload the next time the app is opened.
- Two people typing in one text box are not merged letter by letter. You choose one version.
- The sign-in token is kept in the browser's localStorage. Use https in production.
- No password reset or email verification.
- The timeline stored in the browser is not trimmed.

## Troubleshooting

- **`JWT_SECRET is missing`:** create `server/.env` as above. `npm run demo` does not need it.
- **Port 4000 in use:** close the other program, or set `PORT` in `server/.env` (for `demo` or `start`).
- **MongoDB download fails in `npm run demo`:** check the internet connection or proxy, or use your own database as above.
- **MongoDB will not start on Windows:** install the Microsoft Visual C++ Redistributable (x64), or use Atlas.
