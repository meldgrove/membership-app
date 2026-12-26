# Deployment

How to run the membership app on a Linux server with Docker Compose and Caddy.
Every variable is described in [Configuration](configuration.md).

## What runs

`compose.yaml` builds one image from the checkout and starts:

- `postgres`: PostgreSQL 18, with its data in the volume `postgres`.
- `migrate`: applies the database migrations and adds the first statements and
  experiments, then exits.
- `web`: the membership app and the admin app, on `127.0.0.1:3000`.
- `worker`: sends emails and runs the scheduled jobs.

Both apps have a host name of their own, here `community.example.org` and
`admin.community.example.org`. **Both names go to the same port**: one server
answers for both and picks the app by the `Host` header. The admin API exists
only under the admin name, and any other name gets the answer 421. The reverse
proxy must pass the `Host` header on unchanged, as Caddy does.

## Requirements

- A Linux server with Docker Engine 25 or later, its Compose plugin, Git and
  [Caddy](https://caddyserver.com/docs/install), with at least 2 GB of memory
  for the build.
- Two host names whose DNS points at the server.
- A mailbox or mail service with SMTP. Members sign in with codes by email, so
  nobody gets in without it.

## Setup

1. Get the code:

   ```sh
   git clone https://github.com/simonmcschubert/twinebrook.git /srv/membership-app
   cd /srv/membership-app
   ```

2. Create `.env` (`chmod 600 .env`) with your values:

   ```sh
   APP_URL=https://community.example.org
   ADMIN_URL=https://admin.community.example.org
   APP_NAME=Twinebrook
   # openssl rand -hex 32
   POSTGRES_PASSWORD=
   # openssl rand -base64 33
   AUTH_SECRET=
   SMTP_URL=smtp://user:password@mail.example.org:587
   MAIL_FROM=Twinebrook <community@example.org>
   ```

3. Start it: `docker compose up -d --build`. `docker compose ps` shows `web` and
   `worker` as healthy after a few seconds.

4. Add the site to `/etc/caddy/Caddyfile`, then `systemctl reload caddy`. Caddy
   gets the certificates itself.

   ```text
   community.example.org, admin.community.example.org {
   	reverse_proxy 127.0.0.1:3000
   }
   ```

5. Create the first superadmin:

   ```sh
   docker compose exec web cli create-superadmin admin@example.org "First Last"
   ```

   Open the admin address. It sends you to the membership app, where you sign in
   with a code by email and create a passkey; then the admin app opens. Further
   admins are added there.

If port 3000 is taken, set `PORT` in `.env` and use that port in the Caddyfile.

`TRUST_PROXY=1` (set by `compose.yaml`) says that exactly one proxy, Caddy,
stands in front of the app, so the client's address is read from the last entry
of `X-Forwarded-For`. With a second proxy before Caddy, such as a CDN, set
`TRUST_PROXY=2` in `.env` and
[tell Caddy to trust it](https://caddyserver.com/docs/caddyfile/options#trusted-proxies).

## Email

Before deploying, check that the mail server supports STARTTLS on port 587 or
direct TLS on port 465, or the equivalent on your chosen port. It needs a
trusted certificate for the configured hostname. If the worker cannot establish
an encrypted connection, it sends no mail, including sign-in codes.

Superadmins can change the mail server and the sender in the admin app, under
integrations, without a restart. The app sends a test email first and saves
only what works. These settings need the same encryption in production. The test
email comes from the `web` container, so it must reach the mail server too.

Use SPF and DKIM records in DNS to authorize the mail server for the domain of
the sender. This helps keep sign-in codes out of spam.

The worker retries temporary failures for about two and a half hours. For
sign-in codes, retries stop when the code expires after ten minutes. The admin
inbox shows failed deliveries and skips expired codes.

## Upgrades

Make a [backup](#backup-and-restore), then:

```sh
git pull
docker compose up -d --build
```

The migrations run before the new version starts. There is no way back to an
older version other than restoring the backup.

## Backup and restore

Everything is in the database. Keep a copy of `.env` as well, in a safe place.

```sh
docker compose exec -T postgres pg_dump -U membership -Fc membership > membership.dump
```

Run it every night, for example with cron, and copy the file to another machine.
It holds the answers of every organization: encrypt it and limit who can read it. Deleted
people stay in old backups, so delete those after a fixed time.

To restore, into the same or a fresh setup (this replaces the current data):

```sh
docker compose up -d --wait postgres
docker compose stop web worker
docker compose exec -T postgres dropdb -U membership --if-exists --force membership
docker compose exec -T postgres createdb -U membership membership
docker compose exec -T postgres pg_restore -U membership -d membership --exit-on-error < membership.dump
docker compose up -d
```

Try a restore once before you need it.

## Changing the address

Passkeys belong to the domain of `APP_URL`. After a change to another domain
they stop working, and nobody can repair them: everyone signs in with a code by
email again and creates a new passkey. An admin's old passkey blocks creating a
new one with an email code only, so remove the old passkeys as part of the
change:

```sh
docker compose exec postgres psql -U membership -c "delete from passkeys"
```

Changing only `ADMIN_URL` breaks no passkey, because admins sign in on the
membership app.

## When something is wrong

- `docker compose logs web worker` shows the logs, one JSON line per event.
- `Invalid settings` at the start names the variable and what is wrong.
- `Unknown host` in the browser: the address is neither `APP_URL` nor
  `ADMIN_URL`, or the proxy changes the `Host` header.
- No email arrives: look for `email not sent` in the worker's log. The reason is
  in the database column `emails.last_error`. If a mail server set in the admin
  app stopped working and nobody can sign in any more, go back to `SMTP_URL`:

  ```sh
  docker compose exec postgres psql -U membership -c "delete from settings where key = 'email'"
  ```

- An admin lost every passkey: a backup code brings them back in. Without one,
  make sure that it is really this person, then delete the passkeys in the
  database. The person signs in with a code by email and creates a new one:

  ```sh
  docker compose exec postgres psql -U membership -c \
    "delete from passkeys where user_id = (select id from users where email = 'admin@example.org')"
  ```
