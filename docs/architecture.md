# Fit-Track architecture

Status: approved. The build order is in [plan.md](plan.md).

## 1. Core idea

Fit-Track is **local-first**. Every client writes to its own local database, and the UI reads only from there. A sync engine exchanges changes with the server whenever it is reachable. Offline is therefore the normal code path, not a special case, and the web app and future phone apps behave the same.

```mermaid
flowchart LR
  subgraph Clients
    PWA["Web app (PWA)<br/>IndexedDB"]
    APP["iOS / Android, later<br/>Capacitor + SQLite"]
  end
  subgraph Host["Home server, Docker Compose"]
    WEB["web<br/>Caddy: static files, /api proxy"]
    API["api<br/>Node.js + Fastify"]
    DB[("db<br/>PostgreSQL")]
    UPD["updater<br/>backups and updates"]
  end
  GH["GitHub Releases + GHCR"]
  PWA -->|HTTPS on LAN or VPN| NGINX["Existing nginx<br/>HTTPS, on another machine"]
  APP -->|HTTPS on LAN or VPN| NGINX
  NGINX -->|HTTP on LAN| WEB
  WEB --> API
  API --> DB
  API -->|status, start update| UPD
  UPD -->|outbound only| GH
```

## 2. Decisions

| Area          | Choice                                                 | Why                                                                     |
| ------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| Language      | TypeScript (strict), npm workspaces                    | One language and shared code across client and server                   |
| Runtime       | Node.js 26 LTS                                         | Long support window                                                     |
| API           | Fastify, Zod schemas, generated OpenAPI                | Validated input, and a contract any future client can use               |
| Database      | PostgreSQL, Drizzle ORM and SQL migrations             | Typed queries, reviewable migrations                                    |
| Web           | React, Vite, Tailwind, native dialogs, TanStack Router | Accessible without a component library; works in Capacitor              |
| Local storage | Dexie (IndexedDB) behind a storage interface           | Can be replaced by SQLite in the phone apps                             |
| Phone apps    | Capacitor                                              | One UI codebase for web, iOS and Android                                |
| Sync          | Small custom push/pull protocol                        | See section 5                                                           |
| HTTPS         | Existing nginx reverse proxy                           | Certificates are already managed there; Fit-Track needs none of its own |
| Releases      | release-please, GHCR images                            | Version and notes come from conventional commits                        |

Considered and rejected:

- **Next.js / server rendering:** pages would depend on the server, which contradicts offline use.
- **PowerSync, ElectricSQL and similar:** capable, but they add another service to operate for a few profiles and a few thousand sets per year.
- **Microservices:** one modular API is enough. Module boundaries give the extensibility without the operating cost.

## 3. Repository layout

```text
apps/
  web/         React PWA
  server/      Fastify API: modules/{agents,mcp,profiles,sync,system,updates}
  updater/     the only component with Docker access
  mobile/      Capacitor shell (later)
packages/
  domain/      pure logic: metrics, volume, 1RM, records, statistics, recap, hints
  contracts/   Zod schemas and API types
  sync/        sync engine with storage and transport interfaces
  importers/   CSV parsing and mapping
deploy/        compose.yml, Caddyfile, .env.example
```

`domain`, `contracts` and `sync` must not import React, browser or Node APIs. A lint rule enforces this, because it is what keeps the phone apps cheap.

## 4. Data model

```mermaid
erDiagram
  PROFILE ||--o{ CATEGORY : owns
  PROFILE ||--o{ EXERCISE : owns
  PROFILE ||--o{ PLAN : owns
  PROFILE ||--o{ WORKOUT : owns
  CATEGORY ||--o{ EXERCISE : groups
  PLAN ||--o{ PLAN_EXERCISE : contains
  EXERCISE ||--o{ PLAN_EXERCISE : "used in"
  PLAN |o--o{ WORKOUT : "started from"
  WORKOUT ||--o{ WORKOUT_EXERCISE : contains
  EXERCISE ||--o{ WORKOUT_EXERCISE : "performed as"
  WORKOUT_EXERCISE ||--o{ SET : contains
```

- **Exercise:** `metrics` is any combination of weight, reps, duration, distance and kcal. `loadMode` is external, bodyweight, bodyweight plus weight, or assisted. The editor offers presets such as "Weight × reps", "Stretch / hold" and "Cardio", so nobody has to understand the combinations. It also holds a permanent note and a default rest time.
- **Plan:** name, note, and where prefilled values come from (latest workout or plan targets). Each plan exercise has a set count, a target such as "8–10 reps", and a note.
- **Workout:** name, start, end, body weight, note. It is a copy of the plan, so editing a plan never changes history.
- **Set:** typed value columns, note, kind (warm-up, working, drop) and `completedAt`. Prefilled but unconfirmed sets never count in statistics.
- **Suggestion:** title, reason, the proposed changes, and the decision of the user. An **agent** belongs to one profile and is not synced.
- **Units:** stored as grams, metres and seconds; shown as kg and km.
- **Changing an exercise type** hides fields that no longer apply but never deletes recorded values.
- **Ownership:** exercises belong to a profile. A profile without exercises gets a starter catalogue in the device's language. Its row ids are derived from the profile, and its clocks are older than any real edit, so several devices can add it without duplicates or overwritten changes.

## 5. Sync

Every synced row has a client-generated random UUID, a server revision and a change clock per field. Deleting sets an ordinary `deletedAt` field, so undo works like any other edit. Clocks combine device time with a counter, so a device with a wrong time still sorts its later changes after what it has already seen.

The merge rule lives in `packages/sync` and is used by both server and clients. Its result does not depend on the order or number of times changes arrive.

```mermaid
sequenceDiagram
  participant UI
  participant L as Local DB
  participant S as Sync engine
  participant A as API
  UI->>L: Save set and outbox entry in one transaction
  Note over UI,L: UI updates at once, online or offline
  S->>A: Push outbox batch
  A-->>S: Result per mutation
  S->>A: Pull changes since cursor
  A-->>S: Changed rows and new cursor
  S->>L: Apply and advance cursor
```

| Problem                                 | Rule                                                                                                      |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Connection drops after a push           | Merging the same change twice has no effect, so retries are harmless                                      |
| Two devices edit the same row           | Latest change wins **per field**, so a note edited on the desktop cannot undo "finished" set on the phone |
| Edit against delete                     | The row stays deleted, because edits touch other fields; only undo restores it                            |
| Concurrent writes skipped by the cursor | Revisions come from a per-profile counter locked inside the write transaction                             |
| One invalid change blocks everything    | It is set aside and shown in the sync status; the rest continues                                          |
| Old client after a server update        | Requests carry a protocol version; on a mismatch the client keeps its data and asks to update             |
| New tables after an update              | Older clients ignore them. The update resets the client's cursor once, so it fetches what it missed       |
| Database restored from backup           | The restore must set a new `server_meta.sync_epoch`; clients then send all their rows again               |

Sync runs after each change, on opening or returning to the app, and on a retry timer. It tests the server itself, since "online" on mobile data does not mean the home server is reachable. The first launch and creating a profile need the server; everything afterwards works offline.

Statistics and the recap are computed **on the client** by `packages/domain`, so they also work offline.

## 6. Deployment and security

- `api` and `db` are on an internal Docker network without internet access. Only `web` publishes a port, and nothing is forwarded on the router.
- Internet access is outbound only: GitHub for `updater`. Certificates are handled by nginx.
- The nginx site must allow only LAN and VPN addresses, see `deploy/nginx.conf.example`.
- **Profiles are not security.** Anyone on the network can open any profile. This follows from "no password" and is acceptable only on a trusted network.
- With no login, a malicious website open in a browser at home could try to call the API. The API therefore checks `Host` and `Origin` against the names in `FIT_TRACK_HOSTS`.
- A wildcard certificate keeps the server's exact hostname out of public certificate logs.

### Updates

```mermaid
flowchart TD
  A[Release available] --> B[User presses Update]
  B --> C[Pull images]
  C --> D[Stop API and back up database]
  D --> E[Migrate and start new version]
  E --> F{Healthy?}
  F -->|yes| G[Done]
  F -->|no| H[Restore previous images and database]
```

- For updates, it accepts "install the latest published release" and nothing else: no image names, no commands.
- It offers a release only once its manifest is attached, which CI does last, after all images exist.
- It replaces itself last, through a short-lived helper container.
- PostgreSQL major upgrades and incompatible Compose changes are not automatic; the app shows instructions.
- Every step is written to a journal first. After a crash or power cut the updater undoes the unfinished update when it starts.
- Its Docker socket gives it full control of the machine. Only the API can reach it, and the only input it accepts is the client ID (and for Google the client secret) of a cloud service, checked against a fixed pattern.
- It also makes a daily database backup with retention. Backups should be copied to another disk.
- It can upload the backups to either Google Drive or OneDrive (`cloud.ts`, with one small file per service), signed in with a device code and limited to files of this app. The retention rule is applied to the files in the cloud, so losing the local folder deletes nothing there. The sign-in is stored in the `updater-state` volume.

### Releases

1. Pull requests run lint, type check, tests and a conventional-commit title check.
2. Merges to `main` update a release pull request with the next version and notes.
3. Merging that pull request creates the release, builds amd64 and arm64 images, then attaches the manifest.

A private GitHub repository also works, but the updater then needs a read-only token.

## 7. AI Coach

Rules in `packages/domain` turn the history into hints, on the device and offline. An MCP server in the API answers questions of AI agents with the same rules and statistics, with a token per agent and read-only access to one profile. It can only add rows to the synced table of **suggestions**. The user's devices apply them as ordinary edits, after the user has accepted them. An agent never edits anything directly. Rules, sources and tools are described in [coach.md](coach.md).
