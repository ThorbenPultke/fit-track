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

## Import from another app

Profile → Import workouts reads a CSV file with one row per set, for example from RepCount, Strong
or Hevy. Columns, units and exercises can be corrected in a preview. Importing a file again, or a
newer export of the same app, only adds workouts that are missing.

## Updates and backups

Profile → Updates and backups shows new releases. "Update" makes a backup, installs the release and
goes back to the previous version and data if it does not start. For this, the updater container has
access to the Docker socket and thereby full control of the machine. To do without it, remove the
`updater` service and update with `docker compose pull` and `docker compose up --detach`.

A backup is made every day and before each update, in the folder `FIT_TRACK_BACKUPS`. Two weeks of
daily backups are kept. **Copy the folder to another disk regularly**, or connect OneDrive.

To go back to a backup, run this in the `deploy` folder, first without a name to list them:

```bash
docker compose exec updater node apps/updater/src/restore.ts <backup>
```

The current state is saved first. Entries that are still on a phone or computer are sent again
afterwards, so a restore brings back lost data but does not undo entries made since.

### Backups in OneDrive

Profile → Updates and backups → Connect OneDrive uploads every backup that is kept here, right after
it is made. Fit-Track only gets access to its own folder, `Apps/<name of the application>`.

Microsoft asks for an application ID, which you create once:

1. Open [App registrations](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
   and choose "New registration". Microsoft requires a directory for this; a free Azure account has one.
2. Enter a name such as `Fit-Track` and select "Personal Microsoft accounts only".
3. Under Authentication, set "Allow public client flows" to Yes and save.
4. Copy the "Application (client) ID" into Fit-Track, then enter the code it shows at Microsoft.

OneDrive keeps as many backups as the folder on the server. If that folder is lost, the copies stay.
They are not encrypted by Fit-Track. To restore one, copy it from OneDrive into `FIT_TRACK_BACKUPS`
and continue as above. Disconnecting deletes the sign-in from the server, but no files.

## Develop

Use Node.js 26, or replace `npm` with `./scripts/npm` to run it through Docker.

| Command                                       | Purpose                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| `npm run lint`, `format`, `typecheck`, `test` | Checks that need no services                                               |
| `npm run test:integration`                    | Tests against the PostgreSQL set by `PG*` variables                        |
| `./scripts/e2e`                               | Browser tests against the stack in `E2E_BASE_URL`; creates test profiles   |
| `./scripts/update-test`                       | Installs, rolls back and restores in a throwaway stack; build images first |
| `npm run dev:server`, `npm run dev:web`       | Development servers                                                        |
| `npm run db:generate -w @fit-track/server`    | Create a migration after a schema change                                   |

## Releases

Pull requests are squash-merged and their titles follow
[Conventional Commits](https://www.conventionalcommits.org). Release-please collects them in a
release pull request. Merging that one publishes the release, its notes and the Docker images.

One-time GitHub setup:

- Settings → Actions → General: allow GitHub Actions to create pull requests.
- Settings → General: allow only squash merging, using the pull request title.
