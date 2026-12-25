# End-to-end tests

A real browser against the built apps.

```sh
docker compose -f compose.dev.yaml up -d   # PostgreSQL, Mailpit
npm run build
npx playwright install chromium            # once
npm run test:e2e
```

One server on port 3041 serves both apps (`http://localhost:3041` and
`http://admin.localhost:3041`) with a fresh database, `membership_e2e`, filled
with the demo data. Emails go to Mailpit; the tests read the codes there.
Passkeys come from Chromium's virtual authenticator.

Tests run in parallel and share one database: each test uses people and
organizations of its own.
