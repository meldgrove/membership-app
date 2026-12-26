# Twinebrook

The membership app of Twinebrook, a community of organizations that become AI-native together,
from a single person to a large team. Every few months, each organization
answers a short questionnaire once. The app shows where it stands in seven
areas, suggests experiments to try next and shows what changed.

- **Membership app**: the questionnaire, results with a report as PDF,
  experiments with check-ins, the team, and messages to the community team.
- **Admin app**, on an address of its own: organizations and members, an inbox
  of what needs attention, analytics, the statements and experiments, and a log.
- **Private by design**: only the organization itself sees its answers; the
  community team sees scores ([who sees what](docs/architecture.md#who-sees-what)).
- Sign-in with a code by email or a passkey; no passwords.
- German and English, light and dark, on phones and computers.

## Quick start

You need Node.js 26 and Docker.

```sh
docker compose -f compose.dev.yaml up -d   # PostgreSQL, and Mailpit, which catches every email
cp .env.example .env.local
npm ci
npm run db:migrate
npm run demo                               # invented organizations and people
npm run dev
```

- Membership app: http://localhost:5180
- Admin app: http://admin.localhost:5181
- Sign-in codes and all other emails: http://localhost:8055

| Account                  | Role                                          |
| ------------------------ | --------------------------------------------- |
| `lead@example.org`       | Leads an organization                         |
| `member@example.org`     | Member of an organization                     |
| `admin@example.org`      | Admin                                         |
| `superadmin@example.org` | Superadmin: also admins, settings and the log |

The admin app asks for a passkey. Create one the first time you sign in there.

## Commands

| Command                                                     | What it does                                                              |
| ----------------------------------------------------------- | ------------------------------------------------------------------------- |
| `npm run dev`                                               | Server with worker, and both apps, reloading on changes                   |
| `npm run build`                                             | Builds both apps and the server                                           |
| `npm run lint`, `npm run format:check`, `npm run typecheck` | Checks                                                                    |
| `npm test`                                                  | Unit tests                                                                |
| `npm run test:integration`                                  | Server tests with a database of their own                                 |
| `npm run test:e2e`                                          | Browser tests of the built apps ([e2e/README.md](e2e/README.md))          |
| `npm run db:generate`                                       | Writes a migration after a change to `apps/server/src/db/schema`          |
| `npm run db:migrate`                                        | Applies the migrations and adds the first statements and experiments      |
| `npm run cli`                                               | The operator command, e.g. `npm run cli create-superadmin me@example.org` |

To start again with empty data: `docker compose -f compose.dev.yaml down -v`.

## Structure

| Folder            | Contains                                                |
| ----------------- | ------------------------------------------------------- |
| `apps/web`        | The membership app                                      |
| `apps/admin`      | The admin app                                           |
| `apps/server`     | Both APIs, sign-in, emails, worker and operator command |
| `packages/shared` | API contract, dimensions and scoring                    |
| `packages/client` | What both apps share                                    |

## Documentation

- [Architecture](docs/architecture.md): how it works, who sees what, and why
- [Brand](docs/brand.md): name, logo and color
- [Configuration](docs/configuration.md): every environment variable
- [Deployment](docs/deployment.md): a Linux server with Docker and Caddy,
  upgrades, backups
