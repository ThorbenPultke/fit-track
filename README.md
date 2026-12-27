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

## Develop

Use Node.js 26, or replace `npm` with `./scripts/npm` to run it through Docker.

| Command                                       | Purpose                                             |
| --------------------------------------------- | --------------------------------------------------- |
| `npm run lint`, `format`, `typecheck`, `test` | Checks that need no services                        |
| `npm run test:integration`                    | Tests against the PostgreSQL set by `PG*` variables |
| `npm run dev:server`, `npm run dev:web`       | Development servers                                 |
| `npm run db:generate -w @fit-track/server`    | Create a migration after a schema change            |

## Releases

Pull requests are squash-merged and their titles follow
[Conventional Commits](https://www.conventionalcommits.org). Release-please collects them in a
release pull request. Merging that one publishes the release, its notes and the Docker images.

One-time GitHub setup:

- Settings → Actions → General: allow GitHub Actions to create pull requests.
- Settings → General: allow only squash merging, using the pull request title.
