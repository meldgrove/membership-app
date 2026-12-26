Membership app of the Twinebrook community: a membership app and an admin app
on two hosts, served by one server. Start with [README.md](README.md) and
[docs/architecture.md](docs/architecture.md).

- **This repository is public.** No names of real organizations or people, no
  server names, no internal plans, no secrets. Examples use `example.org`.
- Do not add a license.
- An admin never sees an organization's answers, only its scores. `answers` is
  read only in `apps/server/src/services/rounds.ts` and `results.ts`, and only
  for its own organization or to count them.
- The API contract is `packages/shared/src/api`. Change it there first.
- Every text exists in German and English. Address people informally ("du").
  Plain words, sentence case; a button says what happens.
- Twinebrook is a brand of its own; texts never say Meldgrove
  ([docs/brand.md](docs/brand.md)).
- Interface parts come from `@meldgrove/ui`; no fonts, scripts or styles from
  other servers. Charts are in `packages/client/src/charts.tsx`.
- Node 26. Before a commit: `npm run lint`, `format:check`, `typecheck`,
  `test`, `test:integration`, and `test:e2e` for changes in a flow.
