# Configuration

Every environment variable. Blank values count as unset. The server checks them
when it starts and names each one that is missing or wrong. How often rounds
open and how long they stay open is set in the admin app, under rounds.

## Required

| Variable       | Description                                                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL` | PostgreSQL connection, e.g. `postgres://membership:secret@db:5432/membership`. `compose.yaml` builds it from `POSTGRES_PASSWORD`.                                  |
| `APP_URL`      | The public address of the membership app, e.g. `https://community.example.org`. Passkeys belong to this domain ([Deployment](deployment.md#changing-the-address)). |
| `ADMIN_URL`    | The public address of the admin app, e.g. `https://admin.community.example.org`. Another host than `APP_URL`.                                                      |
| `AUTH_SECRET`  | Signs sessions; at least 32 characters (`openssl rand -base64 33`). A new value signs members out of the membership app.                                           |
| `SMTP_URL`     | The mail server: `smtp://user:password@host:587` (STARTTLS) or `smtps://user:password@host:465`. Percent-encode special characters in the password.                |
| `MAIL_FROM`    | Sender of every email, e.g. `Community <community@example.org>`.                                                                                                   |

The hostnames of `APP_URL` and `ADMIN_URL` must differ, even on different ports.
In production both must use `https`, and the example `AUTH_SECRET` is refused.
Production mail requires STARTTLS with `smtp://` or TLS from the start with
`smtps://`. The mail server needs a trusted certificate for its hostname.
Development and tests can use Mailpit without TLS.

`SMTP_URL` and `MAIL_FROM` are the default for emails. A superadmin can set
another mail server and sender in the admin app, under integrations; those are
used instead. The password entered there is encrypted with `AUTH_SECRET`: after
changing that, enter it again.

## Optional

| Variable                | Default               | Description                                                                                                                                                                                          |
| ----------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_NAME`              | `Community`           | The name in both apps and in emails; at most 60 characters.                                                                                                                                          |
| `TIME_ZONE`             | `Europe/Berlin`       | Decides which calendar day it is, for due dates and reminders.                                                                                                                                       |
| `TRUST_PROXY`           | `0`                   | How many reverse proxies in front of the app append to `X-Forwarded-For`; `1` with a single Caddy (`compose.yaml` sets it). Sign-in limits count per client address, so a wrong number weakens them. |
| `PORT`                  | `3000`                | The port the server listens on. With `compose.yaml`: the port on the server, for the reverse proxy.                                                                                                  |
| `HOST`                  | `0.0.0.0`             | The address the server listens on.                                                                                                                                                                   |
| `DATABASE_POOL_SIZE`    | `10`                  | Database connections per process, 1 to 200. With one connection the worker checks for email every five seconds without listening for notifications.                                                  |
| `LOG_LEVEL`             | `info`                | `debug`, `info`, `warn`, `error` or `silent`. Logs are JSON lines without names, answers or message texts.                                                                                           |
| `NODE_ENV`              | `production`          | `development` and `test` allow `http` addresses.                                                                                                                                                     |
| `APP_ROLE`              | `all`                 | What the process does: `all`, `web`, `worker` or `migrate`. The image sets it from its command.                                                                                                      |
| `WORKER_HEARTBEAT_FILE` |                       | A file the worker touches every few seconds, for health checks. The image sets `/tmp/worker-heartbeat`.                                                                                              |
| `WEB_DIST_DIR`          | `apps/web/dist`       | The built membership app.                                                                                                                                                                            |
| `ADMIN_DIST_DIR`        | `apps/admin/dist`     | The built admin app.                                                                                                                                                                                 |
| `MIGRATIONS_DIR`        | `apps/server/drizzle` | The database migrations.                                                                                                                                                                             |

## Only for `compose.yaml`

| Variable            | Description                                                                                                                   |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_PASSWORD` | Password of the PostgreSQL container, set when its volume is first created. Letters and digits only (`openssl rand -hex 32`). |

## Only for development

| Variable                | Default                                          | Description                                                             |
| ----------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `MEMBERSHIP_SERVER_URL` | `http://localhost:3040`                          | Where the two Vite servers send API requests.                           |
| `VITE_PORT`             | `5180`, `5181`                                   | Port of a Vite server; the membership app has 5180, the admin app 5181. |
| `VITE_CACHE_DIR`        | `node_modules/.vite`                             | A separate cache, to run several checkouts at once.                     |
| `TEST_DATABASE_URL`     | database `membership_test` of `compose.dev.yaml` | The integration tests drop and recreate this database on every run.     |

Use a dedicated database with a name ending in `_test`. The name can contain up
to 63 lowercase ASCII letters, digits or underscores and must start with a
letter or underscore.
