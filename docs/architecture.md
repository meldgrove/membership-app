# Architecture

How the membership app works inside, and why.

Organizations join a community to become AI-native step by step. Every few
months, each organization answers the same short questionnaire once (a
**round**). The results show where it stands in seven areas. It picks what to improve, tries **experiments** and sees in the next round what
changed.

## Parts

One Node.js server (Hono), PostgreSQL, and two React apps:

| Folder            | Contains                                                                                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web`        | The membership app, for members and leads of an organization.                                                                                                                                                       |
| `apps/admin`      | The admin app, for the community team.                                                                                                                                                                              |
| `apps/server`     | Both APIs, sign-in, emails, the worker and the operator command. `src/modules` has the routes, `src/services` the rules they share, `src/db/schema` the tables, `src/content` the first statements and experiments. |
| `packages/shared` | The API contract (`src/api`), the seven dimensions, the roles and the scoring. Server and apps both use it.                                                                                                         |
| `packages/client` | What both apps share: requests, error texts, translation, dates, charts.                                                                                                                                            |
| `e2e`             | Browser tests of the built apps.                                                                                                                                                                                    |

One image runs every process; `APP_ROLE` picks it: `web`, `worker`, both (`all`)
or `migrate`. `cli` is the operator command.

**Two apps, one server, told apart by host.** `src/http/app.ts` looks at the
`Host` header. The admin API exists only on `ADMIN_URL`, the member API only on
`APP_URL`; any other host gets the answer 421. Two hosts mean two origins: the
browser keeps cookies, storage and scripts of the two apps apart. The hostnames
must differ because browsers share cookies across ports. One server
means one deployment and one set of rules.

## Signing in

There are no passwords and no sign-up. An account begins with an invitation or
with `cli create-superadmin`.

- **Code by email**: six digits in the message body, valid for 10 minutes,
  three attempts. An unknown address gets the same answer as a known one, but
  no email.
- **Passkey**: optional for members, required for the admin app.

**The admin app has no sign-in of its own.** Passkeys belong to one domain, so
everyone signs in on the membership app:

1. The admin app stores a random `state` in a cookie and sends the browser to
   `/admin-sign-in` on the membership app.
2. There the person confirms with a passkey (**step-up**). A session that began
   with an email code or more than ten minutes ago is not enough. Whoever has no
   passkey yet signs in with a code and creates one first.
3. The membership app sends the browser back with a **one-time code**: valid for
   60 seconds, stored as a hash, bound to the `state`.
4. The admin app exchanges it for a session of its own, for 12 hours. Removing
   an admin revokes both pending codes and sessions. The server checks the role
   again on every request.

Both apps require their own `Origin` header for POST, PUT, PATCH and DELETE
requests. After sign-in, each app accepts only a return path within that app.
The browser sends only the origin as a referrer, keeping invitation addresses
and sign-in details out of that header.

The two apps share no cookie. The membership session (30 days) opens nothing in
the admin app, and a fault in one app does not open the other. In production,
the admin cookies carry the `__Host-` prefix, which ties them to their exact
host.

### Changing passkeys

An account can have up to 10 passkeys, on devices or hardware keys. Adding,
renaming or removing one, and creating backup codes, needs a **confirmation**
inside the app, however the session began (`auth/confirmation.ts`). It belongs
to one session, is valid for five minutes and allows one change.

| Who                    | Confirms with                         |
| ---------------------- | ------------------------------------- |
| Has a passkey          | One of their passkeys                 |
| Member without it here | A code by email                       |
| Admin without it here  | A code by email **and** a backup code |
| Has no passkey yet     | A code by email                       |

The settings always ask. Only the way into the admin app lets someone who has no
passkey yet, and signed in less than ten minutes ago, create the first one
without a second code.

Access to the mailbox is therefore not enough to take over an admin's account.
A code by email that signs in is not the same as one that confirms.

**Backup codes** are for admins with a passkey: ten codes, each valid once,
stored as hashes and shown only when they are created. A new set replaces the
old one. They do not open the admin app; they allow creating a new passkey,
which does. Members need none, because a code by email always signs them in.

**Testing** a passkey checks its answer on the server and changes nothing.

## Who sees what

| Who         | Sees                                                                                                                                         |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Members     | The answers and results of their organization. The average of other organizations only when at least 5 others have a score.                  |
| Leads       | The same. They answer and send the questionnaire, open rounds, invite people and choose the focus.                                           |
| Admins      | Organizations, members, how many statements are answered, experiments and messages to the team. Scores only of closed rounds. Never answers. |
| Superadmins | The same, plus admins, settings, integrations and the log. Only they delete organizations.                                                   |

Where these rules are enforced:

- The table `answers` is read only through `services/rounds.ts`: the answers for
  the organization they belong to, and for admins only their number.
- The limits (`MIN_PEERS`, `MIN_OUTCOMES`) are in
  `packages/shared/src/scoring.ts`. The server applies them; what a person may
  not see is never sent to the browser.
- `http/middleware.ts` checks who is asking: `requireMember`,
  `requireActiveMember` (for every change), `requireLead`, `requireAdmin`. Every
  member route is limited to the person's own organization.
- The log and the server's log lines hold no answers and no message texts.

## The life of a round

1. **Open.** A lead starts the first round. Each later one opens by itself, by
   default three months after the one before closed. The leads get an email. The
   round keeps a copy of the active statements, so later edits do not change it.
   Only one round per organization is open at a time.
2. **Answer.** The leads share one set of answers. Each answer is saved at once:
   1 to 5, "don't know" or "doesn't apply to us". Everyone in the organization
   can see them.
3. **Send.** A lead sends the answers once every statement has one. That closes
   the round for good, and everyone else gets an email. The day a round is due
   (by default 21 days after it opened) is a goal: the leads are reminded once,
   and the round stays open until someone sends it.
4. **Results.** Closing computes the results and stores them with the round.
   "Don't know" and "doesn't apply" do not count. A missing score is shown as
   missing, never as zero.
5. **Act.** The lead picks up to two dimensions as focus. The app suggests
   experiments for them. An experiment has an owner, regular check-ins and an
   outcome.

A membership that is paused or has ended is read-only.

## Integrations

The admin app has a page for services the app is connected to, with one card
each and for superadmins only. The first one is the mail server for all emails
(`email/mailer.ts`, `services/integrations.ts`).

- `SMTP_URL` and `MAIL_FROM` are the default. They stay required, because the
  first superadmin needs an email to sign in. Settings from the admin app are
  used instead of them, in every process from the next email on.
- New settings are saved only after the mail server has accepted a test email to
  the superadmin. With wrong ones nobody would get a sign-in code, and nobody
  could correct them. Going back to the default is tested in the same way.
- The password is encrypted with a key derived from `AUTH_SECRET` and never sent
  to the browser. It is kept only while mail server, port, encryption and user
  stay the same, so it cannot be sent to another server. After a change of
  `AUTH_SECRET` it cannot be read; the default applies until it is entered again.
- Whoever chooses the mail server could read sign-in codes and sign in as a
  member. That opens nothing an admin could not reach before by inviting an
  address of their own to an organization, and both are in the log.

## The worker

The worker checks the `emails` table every five seconds. With at least two
database connections, a new row also wakes it right away. It retries temporary
failures up to four times over about two and a half hours and deletes the text
after sending. For sign-in codes it stops retrying and clears the text as soon
as it sees the code has expired. Every ten minutes it runs these jobs
(`worker/jobs.ts`), each safe to run at any time and more than once:

| Job                | What it does                                                           |
| ------------------ | ---------------------------------------------------------------------- |
| `open-rounds`      | Opens the next round of active organizations.                          |
| `remind-rounds`    | Reminds the leads of an open round, once, three days before it is due. |
| `remind-check-ins` | Reminds an experiment's owner on the day of a check-in.                |
| `refresh-inbox`    | Finds what needs an admin, and settles items whose reason has gone.    |
| `prune-emails`     | Forgets sent emails after 90 days.                                     |

## Decisions

- **Invitations carry no secret.** The link only fills in the address. Signing
  in with a code sent to that address accepts the invitation. A forwarded or
  leaked invitation is worth nothing, and it cannot expire.
- **One shared set of answers per organization.** It works for one person as
  well as for a team, nobody waits for others, and answering together starts the
  conversation. The app does not show where colleagues disagree. Answers per
  person can be added later.
- **Only leads answer.** One of them is responsible, and everyone sees who that
  can be. When two leads change the same answer, the last change wins.
- **"Doesn't apply" is an answer.** Some statements are about a team. A single
  person can leave them out of the score instead of rating them low.
- **A late round stays open.** Results nobody has sent would be half an answer.
- **Five other organizations** for a comparison. With fewer, an average could be
  traced back to one of them. Each counts once, whatever its size.
- **One organization per account.** Every question about rights has one answer,
  and nobody mixes up two organizations. Whoever works for two uses two
  addresses.
- **Answers belong to the organization.** They hold no names, so they and the
  results stay when people leave. The log keeps names.
- **A shared database, not one per organization.** The comparison needs all of
  them, and small installations stay simple.
- **Files are made on request.** The PDF report and the CSV export come from the
  stored results; there is no file storage to run or back up.
