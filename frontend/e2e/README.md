# End-to-end tests

Playwright drives the whole app (frontend, backend, realtime, Mongo, Redis) behind the Docker ALB, as a person would.

## Running

Start the stack with two overlays: perf's (a fake data source the card tests fetch, on an address the SSRF guard lets through) and the tests' own, `docker-compose.e2e.yaml`. The second sends mails to the log, uses a database of its own (`e2e_ui`) and plain-HTTP cookies, whatever the root `.env` says (a `RESEND_API_KEY` there would mail every test account), and adds a fake identity provider and a backend that counts coverage:

```bash
docker compose -f docker-compose.yaml -f perf/docker-compose.perf.yaml -f frontend/e2e/docker-compose.e2e.yaml up -d --build
cd frontend
pnpm exec playwright install chromium   # once
pnpm test:e2e
```

Drop the test database afterwards with `db.getSiblingDB('e2e_ui').dropDatabase()` in `mongosh`.

### Backend coverage

The overlay builds the backend with `go build -cover`. It writes what ran to `backend/coverage/` when it stops, adding up over runs (delete the folder's files to start over):

```bash
docker compose -f docker-compose.yaml -f perf/docker-compose.perf.yaml -f frontend/e2e/docker-compose.e2e.yaml stop backend
cd backend
go tool covdata percent -i=coverage                                              # per package
go tool covdata textfmt -i=coverage -o e2e.out && go tool cover -func=e2e.out    # per function, total last
```

CI adds the same report to the run's summary.

`E2E_BASE_URL` (default `http://localhost`) and `E2E_MONGO_DATABASE` (default `e2e_ui`) point the tests elsewhere. CI runs them in `.github/workflows/e2e-tests.yml` on a fresh stack.

## How the helpers work (`support/stack.ts`)

- `account(name, plan)` registers through the API, reads the verification link from `docker compose logs backend` and confirms it; a plan other than free is set in Mongo through `docker compose exec mongo mongosh`.
- Sign-up and sign-in are limited per client address. Behind the ALB the backend trusts the private network's `X-Forwarded-For` (`TRUSTED_PROXIES`), so each test account sends an address of its own.
- `signIn(page, account)` signs in from the page's own context, so the refresh cookie lands in that browser as after the form.
- The fake identity provider (mock-oauth2-server, `203.0.113.11:8080`) plays Google and any OAuth2 provider. The browser is told to reach that address through the port published on loopback (`playwright.config.ts`); `consent(page, subject, claims)` logs into it.
- `t('group.key')` reads `messages/en.json`, so a copy change does not break a selector.

## What they cover

| Spec | Flow |
|---|---|
| `auth` | Sign up, verify, land signed in; sign out, protected pages redirect |
| `starters` | A board made from the Trip example has its 4 cards and 2 strands; picking an example keeps a name already typed |
| `boards` | Create a board, drop a note from the sidebar, reload; create another from inside a board |
| `cards` | A card whose source is down says what to check, the rest keeps working; a refused save stays in the form |
| `save-as-type` | A custom card is saved as a card type from its drawer; the form opens filled in, and the saved type is offered in the cards sidebar |
| `duplicate` | A card is duplicated from its toolbar with its title and colour, next to it, and stays after a reload |
| `collaboration` | A second member sees moves and new cards live (logs the propagation time); a viewer gets no editing tools |
| `credentials` | A credential value never shows on the page nor in any response |
| `catalog-search` | The cards sidebar narrows its card types to what is typed (case and accents aside), says when nothing matches, and Escape clears it |
| `curl` | A pasted cURL command fills in a custom card (its credential is not kept as text) and can be tried at once; a paste that is not cURL says so |
| `preview` | "Try request" shows the source's answer, a click on a value fills the output, the card shows it; a failed try says why |
| `connect` | A strand drawn from a card's edge can be dropped anywhere on the other card |
| `strand-hint` | The first-strand hint shows with two cards and no strand, and stays gone after drawing one or dismissing it |
| `dates` | A card's date parameters are picked from the date picker and saved as YYYY-MM-DD |
| `i18n` | The sign-in page switches language; the public pages have an address per language and work without scripts |
| `organizations` | Create, rename, add people, change roles, remove; the last admin stays; a member sees its boards as a viewer; deleted only once empty; not offered on Free |
| `profile` | The name and the language mails arrive in; an access token is shown once, reaches only what tokens may and stops working when revoked; not offered on Free |
| `password-reset` | A mailed link sets a new password once; the old one stops working |
| `sharing` | The share dialog adds, changes and removes people; a member leaves; read-only on Free |
| `styles` | A card's colour, border, alignment and size, a strand's label, arrow, width and colour; a strand is deleted |
| `card-detail` | A forced refresh skips the cache, a card is deleted; a board is renamed and deleted |
| `templates` | A board's card type is written, edited and deleted from its panel |
| `oauth2` | A credential is authorized at its provider and a card's request carries its token |
| `google` | Sign in with Google and back to the page asked for; a cancelled one says so |
| `display` | The theme picked is kept; a phone shows a board without editing tools; the plans without signing in |

Not covered: paying with Mercado Pago (it needs its test accounts and a public address) and live cursors (PeerJS's public server).
