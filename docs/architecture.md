# Architecture

How the membership app works inside, and why.

Organizations join a community to become AI-native step by step. Every few
months, everyone in an organization answers the same short questionnaire (a
**round**). The results show where the organization stands in seven areas. It
picks what to improve, tries **experiments** and sees in the next round what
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
browser keeps cookies, storage and scripts of the two apps apart. One server
means one deployment and one set of rules.

## Signing in

There are no passwords and no sign-up. An account begins with an invitation or
with `cli create-superadmin`.

- **Code by email**: six digits, valid for 10 minutes, three attempts. An
  unknown address gets the same answer as a known one, but no email.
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
4. The admin app exchanges it for a session of its own, for 12 hours. The role
   is read again on every request, so removing an admin applies at once.

The two apps share no cookie. The membership session (30 days) opens nothing in
the admin app, and a fault in one app does not open the other. In production,
the admin cookies carry the `__Host-` prefix, which ties them to their exact
host. An admin who has a passkey can add or remove passkeys only after signing
in with one, so access to the mailbox is not enough to take over the account.

## Who sees what

| Who         | Sees                                                                                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A person    | Their own answers, always.                                                                                                                                                         |
| Members     | Results of their organization's closed rounds. Results per statement only with 3 or more respondents. The average of other organizations only when at least 5 others have a score. |
| Leads       | The same, plus who has submitted. They invite people, open and close rounds and choose the focus.                                                                                  |
| Admins      | Organizations, members, who took part, experiments and messages to the team. Scores only of closed rounds with 3 or more respondents. Never answers.                               |
| Superadmins | The same, plus admins, settings and the log. Only they delete organizations.                                                                                                       |

Where these rules are enforced:

- The table `answers` is read only in `services/rounds.ts`: a person's own
  answers for that person, and all answers of a round once, when it closes and
  its results are computed. No admin route touches it.
- The limits (`MIN_RESPONDENTS`, `MIN_PEERS`) are in
  `packages/shared/src/scoring.ts`. The server applies them; what a person may
  not see is never sent to the browser.
- `http/middleware.ts` checks who is asking: `requireMember`,
  `requireActiveMember` (for every change), `requireLead`, `requireAdmin`. Every
  member route is limited to the person's own organization.
- The log and the server's log lines hold no answers and no message texts.

With one or two respondents, an average per area still says something about
them. Members see it all the same, together with a warning; people are told so
before they answer, and a lead before closing such a round.

## The life of a round

1. **Open.** A lead starts the first round. Each later one opens by itself, by
   default three months after the one before opened. The round keeps a copy of
   the active statements, so later edits do not change it. Only one round per
   organization is open at a time.
2. **Answer.** Each answer is saved at once (1 to 5, or "don't know"), so people
   can stop and continue. Sending is final and needs an answer to every
   statement.
3. **Close.** The round closes when everyone has sent their answers, after its
   last day (by default 21 days), or earlier when a lead closes it. If nobody
   answered by the last day, it gets the same time again.
4. **Results.** Closing computes the results and stores them with the round.
   Unsent drafts are deleted. A missing score is shown as missing, never as
   zero.
5. **Act.** The lead picks up to two dimensions as focus. The app suggests
   experiments for them. An experiment has an owner, regular check-ins and an
   outcome.

A membership that is paused or has ended is read-only.

## The worker

Sends emails from the table `emails`: a new row wakes it, and it looks every
five seconds in any case. A failed email is tried four more times over about two
and a half hours. After sending, the text is deleted. Every ten minutes it runs
these jobs (`worker/jobs.ts`), each safe to run at any time and more than once:

| Job                | What it does                                                           |
| ------------------ | ---------------------------------------------------------------------- |
| `close-rounds`     | Closes rounds whose last day is over, or extends one nobody answered.  |
| `open-rounds`      | Opens the next round of active organizations.                          |
| `remind-rounds`    | Reminds people who have not answered, once, three days before the end. |
| `remind-check-ins` | Reminds an experiment's owner on the day of a check-in.                |
| `refresh-inbox`    | Finds what needs an admin, and settles items whose reason has gone.    |
| `prune-emails`     | Forgets sent emails after 90 days.                                     |

## Decisions

- **Invitations carry no secret.** The link only fills in the address. Signing
  in with a code sent to that address accepts the invitation. A forwarded or
  leaked invitation is worth nothing, and it cannot expire.
- **Results only after closing.** With running results, anyone could compare the
  average before and after a colleague's answer and calculate it.
- **Three respondents** for results per statement, and for admins to see any
  score. With two, each could work out the other's answer.
- **Five other organizations** for a comparison. With fewer, an average could be
  traced back to one of them. Each counts once, whatever its size.
- **One organization per account.** Every question about rights has one answer,
  and nobody mixes up two organizations. Whoever works for two uses two
  addresses.
- **Deleting a person deletes their answers; results stay.** Closed results are
  stored as numbers without names, so an organization keeps its history when
  people leave. The log keeps names.
- **A shared database, not one per organization.** The comparison needs all of
  them, and small installations stay simple.
- **Files are made on request.** The PDF report and the CSV export come from the
  stored results; there is no file storage to run or back up.
