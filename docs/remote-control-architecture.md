# Remote Controller + Local Executor Architecture

## Goal

Cogent should run as two cooperating pieces:

1. Cloud controller: a Vercel-hosted web app where the user logs in, manages devices, submits tasks, watches progress, and opens artifacts.
2. Local executor: a desktop app or background agent running on the user's Mac. It keeps an outbound connection to the cloud controller, receives tasks, executes them through the existing computer-use pipeline, and reports progress back.

The cloud service should never directly control the user's computer. The local executor owns all filesystem, browser, terminal, desktop, and app automation permissions.

## Important Platform Constraint

A Mac cannot execute local automation while it is asleep. Closing the laptop lid usually sleeps the machine unless it is in a supported closed-display/clamshell setup or otherwise kept awake by macOS power settings and hardware conditions.

The product should treat a sleeping/offline Mac as unavailable:

- Cloud controller accepts and queues tasks.
- Local executor sends heartbeats while online.
- If the executor stops heartbeating, the cloud shows the device as offline.
- Queued work resumes only when the executor wakes and reconnects.

For reliable unattended execution, recommend one of these setups:

- Mac mini / desktop Mac always powered.
- MacBook connected to power in a supported closed-display setup.
- MacBook kept awake while open using the app's keep-awake mode.

## Why Local Executor Pulls Tasks

The local executor should poll or long-poll the cloud API over outbound HTTPS:

```mermaid
sequenceDiagram
  participant User as Browser on Vercel
  participant Cloud as Vercel API + DB
  participant Mac as Local Executor

  User->>Cloud: Create task for device
  Cloud->>Cloud: Store queued task
  Mac->>Cloud: Heartbeat + poll for work
  Cloud-->>Mac: Return next task
  Mac->>Mac: Execute desktop/browser/filesystem actions
  Mac->>Cloud: Stream status, logs, artifacts
  User->>Cloud: Read progress and open artifacts
```

This avoids inbound networking, NAT traversal, and exposing a local port to the internet.

Vercel Functions are best used for HTTP API requests, streaming responses, and short background work. They are not the right place to run long-lived desktop automation. If realtime push is needed later, use a managed realtime provider or continue with long-polling from the local executor.

## Core Data Model

The cloud control plane needs persistent storage, such as Vercel Postgres, Neon, Supabase, or another hosted database.

Suggested tables:

- `users`: email, name, auth provider identity.
- `devices`: user id, device name, public id, hashed device token, platform, app version, last heartbeat, status.
- `tasks`: user id, device id, prompt, status, priority, created time, claimed time, completed time.
- `task_events`: task id, event type, message, tool metadata, timestamps.
- `artifacts`: task id, title, kind, storage URL, metadata.

## Device Pairing Flow

1. User logs in on the Vercel web app.
2. User clicks "Add device".
3. Cloud creates a short-lived pairing code.
4. User opens the local executor and enters the code.
5. Local executor exchanges code for a long-lived device token.
6. Only the hashed token is stored in the cloud database.
7. Local executor stores the raw token in the OS keychain.

## Execution Protocol

Minimum HTTP API:

- `POST /api/devices/pair/start`: create pairing code.
- `POST /api/devices/pair/complete`: exchange code for device token.
- `POST /api/devices/heartbeat`: update online status.
- `POST /api/tasks`: create task from web UI.
- `POST /api/executor/poll`: local executor asks for work.
- `POST /api/executor/tasks/:id/events`: executor posts status/tool events.
- `POST /api/executor/tasks/:id/complete`: executor marks success/failure.
- `POST /api/artifacts`: executor registers generated files.

The executor should use an idempotent task claim:

1. Poll returns only tasks in `queued` state.
2. Cloud atomically changes task from `queued` to `claimed`.
3. Executor periodically heartbeats while task is running.
4. If heartbeat expires, task can become `stale` and require user action before retry.

## Local Executor App

The first version can reuse the existing Express server and agent pipeline:

- Run local Node process on the Mac.
- Keep the existing desktop/browser/filesystem tools local.
- Add a cloud connector loop.
- Add a menu bar or small desktop UI for login, pairing, online/offline state, and permissions.

Later packaging options:

- Electron: fastest path because the current project is React + Node.
- Tauri: smaller binary, but requires more native integration work.
- LaunchAgent: run the executor on login in the background.

## Security Rules

- Cloud cannot execute arbitrary local commands directly.
- Every task is assigned to one paired device owned by the user.
- Device tokens are scoped to executor APIs only.
- The local executor enforces local permissions and approval mode.
- Sensitive settings, including model API keys, should stay on the executor or be stored as encrypted cloud secrets.
- All artifacts uploaded to the cloud must be explicitly marked as shareable by task policy or user setting.

## Vercel Deployment Shape

The Vercel app should include:

- Hosted React/Next.js control UI.
- Serverless API routes for auth, devices, tasks, events, and artifacts.
- Hosted database.
- Optional blob storage for artifacts and screenshots.

The local executor should not be deployed to Vercel. It is distributed as a downloadable Mac app or started locally during development.

## Next Implementation Steps

1. Split the project into `apps/web` and `apps/executor`, or keep the current app as executor while creating a new cloud web app.
2. Add cloud database schema for users, devices, tasks, events, and artifacts.
3. Implement device pairing endpoints.
4. Implement executor polling loop locally.
5. Move the current message/task UI into the cloud controller.
6. Add task event rendering so web users can watch local execution.
7. Package the executor as a local app with startup and keep-awake controls.
