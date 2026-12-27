# Fit-Track

A self-hosted, local-first workout tracker. See the [architecture](docs/architecture.md) and the
[implementation plan](docs/plan.md).

## Run from source

Only Docker is required. Create `deploy/.env` from [deploy/.env.example](deploy/.env.example), set
`POSTGRES_PASSWORD`, then run:

```bash
docker compose -f deploy/compose.yml -f deploy/compose.build.yml up --build --detach --wait
```

Open <http://localhost:8080>. To run a published release instead, leave out
`-f deploy/compose.build.yml` and `--build`.

## Use it on your phone

Offline use needs HTTPS, provided by a reverse proxy in front of Fit-Track.

1. In `deploy/.env`, set `FIT_TRACK_BIND` to the server's LAN address and add the public name to
   `FIT_TRACK_HOSTS`, for example `localhost,fit.example.org`. Restart the stack.
2. Adapt [deploy/nginx.conf.example](deploy/nginx.conf.example) for your nginx. Keep its rules that
   limit access to private networks: Fit-Track has no passwords.
3. Point the DNS name to the LAN address of nginx. Some routers, such as FRITZ!Box, need an
   exception for names that resolve to local addresses (DNS rebind protection).
4. Open the address in Safari, tap Share, then "Add to Home Screen", and use the installed app.

After restoring a database backup, make all devices send their data again:

```sql
UPDATE server_meta SET sync_epoch = gen_random_uuid();
```

## Develop

Use Node.js 26, or replace `npm` with `./scripts/npm` to run it through Docker.

| Command                                       | Purpose                                                                  |
| --------------------------------------------- | ------------------------------------------------------------------------ |
| `npm run lint`, `format`, `typecheck`, `test` | Checks that need no services                                             |
| `npm run test:integration`                    | Tests against the PostgreSQL set by `PG*` variables                      |
| `./scripts/e2e`                               | Browser tests against the stack in `E2E_BASE_URL`; creates test profiles |
| `npm run dev:server`, `npm run dev:web`       | Development servers                                                      |
| `npm run db:generate -w @fit-track/server`    | Create a migration after a schema change                                 |

## Releases

Pull requests are squash-merged and their titles follow
[Conventional Commits](https://www.conventionalcommits.org). Release-please collects them in a
release pull request. Merging that one publishes the release, its notes and the Docker images.

One-time GitHub setup:

- Settings → Actions → General: allow GitHub Actions to create pull requests.
- Settings → General: allow only squash merging, using the pull request title.
