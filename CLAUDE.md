# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this project is

A universal information dashboard ("tablero de información universal") where users create boards containing **post-its** — configurable cards that fetch data from external APIs, transform it via [gojq](https://github.com/itchyny/gojq) queries, and display it on an [XyFlow](https://svelteflow.dev/) canvas. Boards update live for every connected user.

## Monorepo layout

`backend/` (Go API), `realtime/` (Node socket service), `frontend/` (SvelteKit SPA), `mcp/` (xmcp MCP server, see `mcp/README.md`) and `perf/` (measurement scripts: propagation latency, k6 load, socket capacity, with a fake data source as a compose overlay; see `perf/README.md`). `frontend/CLAUDE.md` and `realtime/CLAUDE.md` hold the notes for those services; they load when working in that folder.

### Two deployment targets, one topology

The app runs on **Docker (compose)** and on **Vercel**. Both put the services behind a single origin and route by path prefix (`/api`, `/ws`, `/mcp`, `/`). The frontend relies on this: it never needs to know a backend host (see "How the frontend finds the backend").

| | Docker | Vercel |
|---|---|---|
| Router | `alb` (nginx.conf) | `vercel.json` rewrites |
| Frontend build | `ADAPTER=static` → `build/` served by nginx | default `adapter-vercel` → `.vercel/output` |
| Config source | root `.env` (compose builds the connection URLs) | per-service env vars in the Vercel project |

The SvelteKit adapter is selected in `frontend/svelte.config.js`: **Vercel is the default**, and `frontend/dist/Dockerfile` sets `ENV ADAPTER=static`. Keep it this way round so a missing variable can never break the Vercel deployment.

## Running locally

### Full stack (Docker)
```bash
cp .env.example .env   # set the passwords and SECRETS_MASTER_KEYS
docker compose up --build
# App at http://localhost (port 80), or http://<your-LAN-IP> from other machines
```
- Only `alb` publishes a port (80). Mongo, Redis, backend and realtime are reachable only inside docker networks; `mongo` and `redis` networks are `internal: true`.
- To debug a DB from the host, bind it to loopback only, e.g. mongo `ports: ["127.0.0.1:27017:27017"]`. Use `&directConnection=true` in the URI from the host.
- Mongo runs as a single-node replica set (`rs0`, keyfile auth) because change streams require one. The healthcheck initiates it on first boot. An old standalone `mongo_data` volume must be removed (`docker compose down -v`).
- Passwords are embedded in connection URLs, keep them URL-safe (letters, digits, `- _ .`).

### Backend only
```bash
cd backend
go run .                # listens on :$PORT (default 31126)
```
Needs MongoDB, Redis, `SECRETS_MASTER_KEYS` and `AUTH_SIGNING_KEYS` (see `backend/.env.example`). The main package spans `main.go`, `app.go` and `maintenance.go`, so build it as a package (`go run .`, `go build .`), never `go run main.go`.

Maintenance (one-shot, exits afterwards): `go run . -migrate`, `go run . -rewrap-keys`, `go run . -rotate-key <kind>:<owner>`, `go run . -rotate-all-keys`, `go run . -reconcile-billing` (re-syncs every live Mercado Pago subscription).

**Migrations** (legacy collection renames in `ports/mongo/collections.go`, then `EnsureIndexes`, then the built-in well-known seed, all idempotent): a plain start runs them before serving, except on Vercel (`VERCEL=1`), where every cold start and scale-out boots a new instance. There the backend service's `buildCommand` in `vercel.json` runs `./server -migrate` once per deploy, **only when `VERCEL_ENV=production`**: preview deployments share the production `MONGODB_URI`, so a branch must not create its indexes or seed its built-ins there before it merges. `-migrate` needs only Mongo; if it fails the build fails and the previous deployment keeps serving. A rename uses `renameCollection`, falling back to a `$out` copy plus a drop where the server refuses it (Atlas shared tiers), and lists collections unfiltered (those tiers only take an exact name or a regex as a `listCollections` filter). It refuses to run when both the old and the new collection hold different documents (merge them by hand); a copy cut short before the drop is finished on the next run.

### Realtime only
```bash
cd realtime
pnpm install
pnpm build:dev && pnpm start:dev   # tsc → node dist/server.js, listens on :$PORT (default 3000)
```
Needs `MONGODB_URI` (replica set), `REDIS_URL` and `API_URL` (see `realtime/.env.example`). `pnpm test` compiles and runs `node --test` on `src/*.test.ts` (no services needed), `pnpm lint` runs Prettier and ESLint; CI runs both (`.github/workflows/realtime-tests.yml`). `package.json` pins pnpm via `devEngines` (`^12.3.4`, downloaded automatically).

### Frontend only
```bash
cd frontend
pnpm install
pnpm dev                # Vite dev server
```
`pnpm dev` is not behind the ALB, so `/api` and `/ws` do not exist on the dev origin. To use the Docker stack as the API, set `VITE_API_URL=http://localhost` in `frontend/.env` (the ALB on port 80 routes `/api` and `/ws`; leave `VITE_REALTIME_URL` empty). Docker does not publish the backend (31126) or realtime (3000) ports. If you run those services yourself instead, use `VITE_API_URL=http://localhost:31126` and `VITE_REALTIME_URL=http://localhost:3000` (websocket-only transport, so no CORS is needed on realtime). Use `pnpm dev --host` and your LAN IP to open the dev server from another machine. With `VITE_API_URL` pointing at another origin the refresh cookie is not sent (fetch only sends cookies same-origin), so signing in works but a reload signs you out.

## Environment variables

| Service | Variable | Notes |
|---|---|---|
| root (compose) | `MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD` | Required. Compose builds `MONGODB_URI` from them |
| root (compose) | `MONGO_DATABASE` | Default `prod` |
| root (compose) | `REDIS_PASSWORD` | Required. Compose builds `REDIS_URL` from it |
| root (compose) | `SECRETS_MASTER_KEYS` | Required (backend). `<version>:<base64 of 32 bytes>`, comma-separated for rotation; the highest version encrypts |
| root (compose) | `AUTH_SIGNING_KEYS` | Required (backend). Ed25519 seeds `<kid>:<base64 of 32 bytes>`, comma-separated; the first signs, all verify |
| root (compose) | `PLATFORM_ADMINS`, `AUTH_COOKIE_SECURE`, `GOOGLE_SIGNIN_CLIENT_ID`, `GOOGLE_SIGNIN_CLIENT_SECRET`, `GOOGLE_ISSUER`, `RESEND_API_KEY`, `MAIL_FROM`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `BILLING_USD_ARS`, `MP_BASE_BACK_URL` | Passed to the backend (below) |
| backend | `PORT`, `MONGODB_URI`, `MONGO_DATABASE`, `REDIS_URL`, `SECRETS_MASTER_KEYS`, `AUTH_SIGNING_KEYS` | Defaults: `31126`, `mongo:27017`, `prod`, `redis:6379`. Keys are required |
| backend | `PLATFORM_ADMINS` | Emails that are platform admins when they sign in |
| backend | `AUTH_COOKIE_SECURE`, `ACCESS_TTL`, `REFRESH_TTL` | Defaults `true`, `15m`, `720h`. `false` only for plain-HTTP development; keep `true` on Vercel |
| backend | `TRUSTED_PROXIES` | Whose `X-Forwarded-For` names the client for the per-address rate limits: IPs/CIDRs, or `none`. Empty: private networks (the Docker ALB) or, with `VERCEL` set, every address (Vercel replaces the header; checked in production) |
| backend | `GOOGLE_SIGNIN_CLIENT_ID`, `GOOGLE_SIGNIN_CLIENT_SECRET`, `GOOGLE_ISSUER` | Optional "Sign in with Google" (redirect URI `<origin>/auth/google/callback`); empty turns it off |
| backend | `RESEND_API_KEY`, `MAIL_FROM` | Optional mail delivery through Resend. No key: mails go to the log. A key needs `MAIL_FROM` (`Name <addr@verified-domain>`) or the backend refuses to start |
| backend | `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `BILLING_USD_ARS` | Optional Mercado Pago billing. No token: billing off (plans listed, not buyable). A token needs the other two (webhook secret, ARS per USD) or the backend refuses to start |
| backend | `MP_BASE_BACK_URL` | Optional bare origin Mercado Pago returns the payer to (`<origin>/billing/return`) instead of the caller's; Mercado Pago refuses some domains as `back_url` (it refused `corcheria.company`). Pair with the frontend's `VITE_PUBLIC_URL` |
| realtime | `MONGODB_URI`, `REDIS_URL`, `API_URL` | Required, no defaults. `API_URL` is the backend with `/api/v1` (compose: `http://backend:31126/api/v1`) |
| realtime | `MONGO_DATABASE`, `PORT` | Defaults `prod`, `3000` |
| frontend | `VITE_API_URL` | **Leave empty** (see below). Baked in at build time |
| frontend | `VITE_REALTIME_URL` | **Leave empty.** Optional socket.io origin override, falls back to `VITE_API_URL` then the page origin. Bare origin only |
| frontend | `VITE_PUBLIC_URL` | Optional public origin. Only `/billing/return` reads it: opened elsewhere (the `MP_BASE_BACK_URL` origin, which has no session cookie), `(app)/+layout.ts` redirects it there, query kept, before the session bootstrap (`$lib/billing/public-origin.ts`) |
| frontend | `BUILD_VERSION` | Optional SvelteKit version name |

Each folder has a `.env.example`. Real `.env*` files are git-ignored. On Vercel, set the per-service variables in the project settings (not the root compose ones). The docker frontend build ignores `frontend/.env*` (`frontend/.dockerignore`), so a stray value cannot be baked into the image.

## How the frontend finds the backend

`VITE_API_URL` and `VITE_REALTIME_URL` are empty on purpose. Two places read them:

- `$modules/api.svelte.ts`: `import.meta.env.VITE_API_URL || window.location.href`, then `new URL('/api' + path, base)`. An absolute-path reference keeps only the scheme, host and port of the base, so the page address decides the origin.
- `$modules/sockets.svelte.ts`: `io(VITE_REALTIME_URL || VITE_API_URL || window.location.origin, { path: '/ws' })`. socket.io swaps `http(s)` for `ws(s)` and uses the URL path as the **namespace**, which is why the value must be a **bare origin** (never `http://host/api`, that becomes namespace `/api` and API calls become `/api/api/v1/...`).

Same-origin means one build works on any host (localhost, LAN IP, every Vercel preview URL), needs no CORS, and follows the page's `https` automatically (`wss`). Set them only to reach a service on a different origin.

Over plain HTTP from a LAN address the page is **not a secure context**: `crypto.randomUUID()` is undefined there. Use `uuid()` from `$lib/utils` instead of calling it directly. WebRTC data channels (PeerJS) still work.

## Backend commands (run from `backend/`)

```bash
go build ./...
go test ./...                      # unit tests, no services needed
../run_backend_integration.sh      # or .ps1 — real Mongo + Redis + mock OAuth2 via docker compose
```

CI (`.github/workflows/`): `go-tests.yml` builds, vets and runs the unit tests with `-race`, and runs every integration test against Mongo, Redis and the mock OAuth2 server as service containers (`TestLiveDuende`, which reaches a public demo server, stays out). With `CI` set, an integration helper whose store does not answer fails instead of skipping. `frontend-tests.yml` compiles the messages, runs `pnpm check`, ESLint (Prettier is not enforced yet) and every Vitest project in Chromium, with a coverage summary; `mcp-tests.yml` runs the MCP tests and its build; `realtime-tests.yml` lints and tests realtime.

## Architecture: Backend

Layered Go hexagonal structure. All routes are registered under `/api/v1` (nginx and Vercel forward `/api` untouched, do not strip it). Only `/auth/*`, `GET`/`HEAD /health`, `GET /billing/plans` and `POST /billing/webhook` are public: `app.go` mounts every other controller on a group behind `middleware.RequireAuth`, handlers read the caller with `middleware.Principal(c)` (never from the body or the query), and `/system/*` adds `middleware.RequireAdmin`. Anything the caller may not touch answers `404`.

```
main.go                           bootstrap, maintenance flags, Run
app.go                            newApp(): the whole service graph (shared with integration tests)
maintenance.go                    -migrate / -rewrap-keys / -rotate-key / -rotate-all-keys
common/
  models/          domain types (User, Principal, Board, PostIts, Secret, SecretScope, SecretRef, Grant, Group, Org, DataKey, OAuth2Material, SystemSecretName)
  infrastructure/  port interfaces (Database, Cache, Executer, UserStore, SessionStore, TokenSigner/Verifier, PasswordHasher, RateLimiter, Mailer, IdentityProvider, SecretStore, KeyStore, GroupStore, OrgStore, Access, ScopePolicy, SecretResolver, Pinger, ...)
  ports/
    mongo/         Database, UserStore, SecretStore, KeyStore, GroupStore, OrgStore, WellKnownStore and PostitTemplateStore impls (collections: users, boards, postit, secrets, data_keys, groups, orgs, well_knowns, postit_templates; uuid codec)
    redis/         Cache (post-it results), Locker, HandshakeStore, refresh sessions and rate limits
    jwt/           access tokens: EdDSA keyring over AUTH_SIGNING_KEYS
    password/      argon2id hashing
    oidc/          Google sign-in (OIDC code flow)
    mail/          Mailer: renders embedded templates (templates/<locale>/<name>.tmpl: subject, preheader, heading, html, action, note, text; framed by layout.html.tmpl and the locale's common.tmpl: greeting, fallback, footer, signature) and hands them to a Sender (Resend, or the log without RESEND_API_KEY)
    crypto/        Sealer (master key ring = KEK) and Keyring (one wrapped data key per scope)
    oauth/         OAuth2 token endpoint client
    mercadopago/   PaymentGateway over the official Mercado Pago Go SDK (subscriptions, invoices, webhook signature)
    executer/      DewIt — HTTP fetch + gojq transform (json.go, html.go)
    safehttp/      SSRF-safe HTTP client
  services/
    auth/          register, verify email, login, refresh rotation (10 s reuse grace, then the whole family is revoked), logout, forgot/reset password, Google sign-in; rate limits per address and per account
    users/         a user's own profile
    health/        pings Mongo and Redis at once (1 s each): ok, degraded (no Redis) or down (no Mongo)
    entitlements/  a user's, board's or org's plan limits (through the payer) and the caller's usage
    billing/       plans with ARS prices, Mercado Pago subscribe/sync/change/cancel, reconcile
    access/        the access resolver: a principal's role on a board (owner|editor|viewer), in a group (owner|member|viewer) and in an organization (admin|member)
    boards/        board CRUD and members by role (+ purges the board's and its members' secrets and data keys on delete / on removing a member)
    groups/        groups that own secrets: create (optionally in an org), members, delete (+ purge)
    orgs/          organizations: create, rename, members by email (the last admin stays), delete once nothing belongs to it (+ purges what a leaving member kept on its boards)
    postits/       post-it CRUD + execution + caching + secret injection
    wellknowns/    the well-known catalogue: list/get for anyone, put/delete/restore for admins; built-in seed (builtin.go)
    postittemplates/ post-it templates: card types users define for themselves, a board or an org (scope perms, ForBoard, Usable)
    secrets/       vault: put/list/delete per scope, policy (CanManage/CanView/CanUse), bindings, grants, usable listing, OAuth2 handshakes, platform providers, key rotation
  controllers/
    middleware/    RequireAuth (bearer → Principal), RequireAdmin, SameOrigin (Sec-Fetch-Site on the cookie routes)
    auth/          Gin routes /v1/auth (the refresh cookie: httpOnly, Secure, SameSite=Strict, Path /api/v1/auth)
    users/         Gin routes /v1/users/:id
    health/        Gin route /v1/health, GET and HEAD (public; HEAD for uptime monitors; 200 while Mongo answers, 503 otherwise; `version` is `VERCEL_GIT_COMMIT_SHA`, short)
    billing/       Gin routes /v1/billing/* (plans and webhook public)
    boards/        Gin routes /v1/boards (+ strands, members)
    postits/       Gin routes /v1/post-its
    groups/        Gin routes /v1/groups
    orgs/          Gin routes /v1/orgs
    wellknowns/    Gin routes /v1/well-knowns
    postittemplates/ Gin routes /v1/{users,boards,orgs}/:id/postit-templates, /v1/boards/:id/postit-templates/usable, /v1/postit-templates/:key
    secrets/       Gin routes /v1/{boards,users,groups}/:id/{secrets,oauth2}, /v1/boards/:id/members/:user/*, /v1/boards/:id/secrets/usable, /v1/system/*, /v1/oauth2/*
```

**Personal access tokens** (`services/tokens`, collection `access_tokens`): a developer creates `tiu_pat_…` tokens (7/15/30 days, max 10 active) at `/users/:id/tokens` for tools such as the MCP server. Only the SHA-256 is stored. `tokens.Verifier` wraps the JWT keyring, so `RequireAuth` takes both; a token principal has `Token: true`, is never admin, and `RestrictAccessTokens` lets it reach only an allowlist (reads, a card's settings, the well-known catalogue and `GET /boards/:id/postit-templates/usable` included, plus creating, editing and deleting boards, cards and strands, trying a request (`POST /post-its/preview`), and the card types of a user or a board (list, create, read, replace, delete; the post-it templates service refuses an organization's to tokens), so an agent can set things up for its person and undo its own mistakes; never secrets, sharing, orgs, tokens or system routes; `403 token_not_allowed` otherwise; board roles still apply), so a new route is closed to tokens by default.

**Plans and billing** (`models/plan.go`, `services/entitlements`, `services/billing`, `ports/mercadopago`): a user is on `free|pro|max` (`User.Plan`, `PlanExpires`; empty or expired is free, a platform admin is max). `models.LimitsFor(plan)` is the one table of limits (orgs, boards per space, seats, nodes per board, templates per scope, secrets, groups, `min_rate`, `force_refresh`, `api_access`, price), also served to the frontend. A board's limits come from its payer: the board owner, or for an org board `Org.Payer()` (`Org.Owner`, else the first admin); a secret counts against `Secret.BilledTo`. Only new creations are refused, as `402 {"error":"plan_limit","limit","max","plan"}` (`middleware.PlanLimit` in each controller's `fail`), so an account over a limit keeps what it has. Every count-then-create runs in a turn, `Entitlements.Hold(limit, holder)` (a Redis lock `limit:<limit>:<holder>`, waiting up to 5 s, then `ErrRateLimited`), so parallel requests cannot both take the last unit; the holder is `user:<id>`, `org:<id>`, `board:<id>`, `group:<id>` or the template scope, and what was loaded before the turn (a board's cards or people, a group, an org) is read again inside it. A card's cache TTL is `max(Rate, min_rate)`; `?fresh=1` (answered `no-store`) or the header `X-Fresh: 1` (what the frontend sends, so the new answer replaces the browser's copy) is Max only (1 per 10 s per card, `402 force_refresh` otherwise). Personal access tokens need `api_access`: `TokenService.APIAccess` is checked on create and on every resolve (`402 api_access`). Board responses carry `limits`, `seats_used` and `secrets_left`; the profile carries `plan`, `plan_expires`, `limits`. Admins set a plan with `PUT /system/users/:id/plan {plan, expires?}`. Payment is a monthly Mercado Pago subscription (collection `subscriptions`, `_id` = preapproval id): `POST /billing/subscribe {plan, payer_email}` creates it and answers MP's `init_point`, MP returns to `/billing/return`, which calls `POST /billing/sync`; the webhook (`x-signature` HMAC checked, processed synchronously, never trusting its body: every event re-reads the subscription from MP) sets `Plan` and `PlanExpires = next payment + 5 days`, so a cancelled or unpaid subscription falls back to free on its own. `PUT /billing/subscription {plan}` upgrades now and downgrades on the next paid invoice, `DELETE` cancels (access lasts until `PlanExpires`). `back_url` (the caller's origin, or `MP_BASE_BACK_URL`) and the webhook must be public HTTPS (Mercado Pago rejects localhost and some domains, `corcheria.company` among them; test through a tunnel). The billing routes are closed to tokens. Sizing and pricing rationale: `docs/plan-monetizacion.md`.

Plan operations: to grant a plan without payment, set it in Mongo (`db.users.updateOne({email}, {$set: {plan: "pro"}, $unset: {plan_expires: ""}})`, or `plan_expires: ISODate(...)` for a temporary one, `$unset` both to go back to free) or call `PUT /system/users/:id/plan` as an admin. It applies on the next request (limits are read from the DB, never the token); the user's open tab shows it after a reload, and a live subscription's next webhook overwrites it. To test billing without cost use Mercado Pago test accounts (a test seller's access token, a test buyer's email, test cards) behind an HTTPS tunnel with the webhook pointed at `<tunnel>/api/v1/billing/webhook`; never on a Vercel preview without a Preview-scoped database, since previews share the production `MONGODB_URI`.

**Authentication**: email/password (argon2id, email verified through a mailed link) or Google sign-in. A session is a 15-minute EdDSA access token, kept by the frontend in memory and sent as `Authorization: Bearer`, plus a rotating refresh token in Redis carried by the httpOnly cookie `tiu_refresh` (only `/auth/refresh` and `/auth/logout` read it, and refuse cross-site requests). The principal is `{ID: sub, Admin}`; `Admin` comes from `PLATFORM_ADMINS` at sign-in. Mails (`models.Mail{To, Locale, Template, Vars}`) go out in the recipient's `User.Locale` (`en|es`, set on registration or Google sign-up from the frontend's locale, changed with `PATCH /users/:id`); a new template needs a file per locale (`LoadTemplates` refuses to boot otherwise). Login, registration and reset mails are limited per client address and per account, adding people by email (boards and organizations share it) per user: `429 rate_limited`.

**Post-it execution flow**: `ExecutePostIt` → check Redis cache → on a miss, join the run already under way for the same card and settings, if any (`singleflight`, per process; a failure is shared, not kept) → `prepare` (map every `$TOKEN` in params/headers/queries to a `SecretRef`: the post-it's `Bindings[TOKEN]` if present, else the board's own scope by name; resolve them as the post-it's `RunAs` principal through `ResolveAs`, which re-checks `CanUse`; then inject the well-known's **system secrets** last, into a clone) → `DewIt.Execute` (HTTP GET to `Resource`, apply query params/headers from `Params`, fill `$field`s in the address itself (`fillResource`: a path value is escaped segment by segment, so `owner/name` works but `?`, `#` and `..` cannot escape the path; a host value must be a plain host name, and the SSRF-safe client still decides where it may go), parse JSON, run `gojq` query) → store result in Redis for `Rate` seconds (`infrastructure.CardResult`: the data, when the source was asked and its lifetime, under `result:<card>`). The answer carries `Cache-Control: private, max-age=<lifetime>` and `Age: <seconds since the source was asked>`, so the browser reuses it without asking until the source is due again (`max-age=10` and no `Age` for a card without a rate; nothing on a failure). There is no conditional request: the frontend asks at `?rev=<the card's rev>`, so an edit changes the address. A bound secret the principal may no longer use makes the card answer `403`; an unbound board token nobody stored is sent verbatim. Saving a card's settings (`PATCH /post-its/:id/settings`, which writes only the `postit` document) also raises the card's `rev` on the board (`BumpPostIt`, after the cached result is dropped), so the board's change stream reaches every open client and they run the card again (`$lib/cards/revisions.ts` in `BoardContent`'s live update). A card that cannot run answers `{error, code, status?}`: `error` is the message (the MCP server shows it to the agent), `code` is what the board turns into what to check: `source_status` (`502`, with the source's `status`), `source_timeout` (`504`), `source_unreachable` / `source_unreadable` (`502`), `query_failed` (`422`), `credential_unavailable` (`403`), `card_unavailable` (`503`); the executer wraps the cause in `infrastructure.SourceStatusError` or `ErrSource*`/`ErrQueryFailed`.

**Board roles** (`models.BoardRole`, `owner > editor > viewer`): the owner is `Board.Owner`, everyone else is in `Board.Members` with `editor` or `viewer`. Every check asks `infrastructure.Access` (`services/access`, the one place a role is decided) and compares with `AtLeast`. Viewers read the board, its members and card results; editors also draw strands and create, edit, move and delete cards; the owner also renames, deletes and shares (by email, `PUT /boards/:id/members`). Anyone may leave. Below the role a route needs, the board answers `404`. Board responses carry the caller's `role`. **Organizations** (`models.Org`, roles `admin|member`) are a minimal tenant: a board or group created with `org` (by someone in it) reaches every member without being shared. On an org board, admins act as owners and members as viewers; the higher of that and the board's own role wins, so promoting a member is an explicit `PUT /boards/:id/members`. In an org group, admins act as owners and members only see it (`GroupViewer`): a group's secrets stay with the people it lists. An org keeps at least one admin (enforced in the Mongo filter) and is deleted only once no board or group names it (`409 org_not_empty`). **Post-it writes act as the caller**: they must be an editor; `bindings` are validated with `CanBind` as the caller; `RunAs` is stamped on create and whenever `params`/`bindings` change. Cards saved before `run_as` existed run as the board owner.

**Well-Knowns** (`models.WellKnown`, collection `well_knowns`, `services/wellknowns`): one document per ready-made card (e.g. `temperature`, `dolar_oficial`, `nasa_apod`; `static_card` and `image` make no request and answer with their own params) holding the request (resource, headers, queries, query, rate), an example title per language (`title_en`/`title_es`: the hint shown when creating a card in that UI language, and the title of a card created without one; a card always stores a single title), `system_secrets`, and what the frontend renders: en/es names, `parameters` (the form; also the template's `Params`, a parameter without default is required) and `outputs` (with en/es examples). `GET /well-knowns[/:key]` is for anyone signed in (tokens too; `system_secrets` only shown to admins); `PUT /well-knowns/:key` (create or replace, checked by `WellKnown.Validate`), `DELETE` and `POST /well-knowns/:key/restore` are for platform admins. Delete is a tombstone (`deleted: true`): hidden from listings and new cards, but cards already made keep running (their template is copied on creation and `systemParams` still reads the tombstone). Each migration (every boot on Docker, each production deploy on Vercel, see "Migrations") seeds `wellknowns.Builtin()` with `$setOnInsert`, so only keys absent from the collection are inserted: admin edits and deletions survive, a new built-in appears on the next boot or production deploy, `docker compose down -v` reseeds everything. Creating with `WellKnown` fills in resource/query/rate from the definition; `Params` provides variable overrides. Placeholders are lowercase (`$credential`, `$api_key`); user secret names are uppercase (`$MY_KEY`). A parameter's `type` is `string`, `number`, `secret`, `date` (YYYY-MM-DD) or `datetime` (RFC 3339); a date or date-time value (and default) that does not parse is refused with `400` on create, on edit and in `Validate` (`WellKnownParameter.CheckValue`, `ErrInvalidParameter`). Seeding also retypes a stored built-in's date parameters still typed `string` (`typedParameters`), since `$setOnInsert` never rewrites a stored definition. `systemSecrets` maps a placeholder to a `models.SystemSecretName` that is resolved from the system scope at execution time and never stored on the post-it.

**One-off cards**: `POST /post-its` without `well_known` stores the card's own `resource` (a URL string), `request`, `response`, `query` and `rate`; the board entry's `type` is `""`. `validateOneOff` (`services/postits/oneoff.go`) allows a `GET` or a `POST` to an http(s) URL (method defaults to `GET`; a `GET` drops its body, a `POST` may carry one JSON document of at most 16 KB, `models.MaxRequestBody`), `json|html`, a non-empty query, at most 20 headers/queries/outputs (`400` otherwise). A credential in the body is a whole string value `"$NAME"` (`models.BodyStrings`/`ReplaceBodyStrings` work on the decoded document, so a value with quotes stays one JSON string); `secretRefs` binds and checks it like a header's, and the executer fills it in a clone and sends the body as `application/json` unless the card sets its own `Content-Type`. A card type (a post-it template or a well-known) may `POST` too, with the same body rules, except that a whole string value names one of its parameters (`"$name"`, lowercase, sent as text even for a `number`; a credential is a `secret` parameter) or, in the catalogue, one of its `system_secrets`. `PATCH /post-its/:id/settings` also takes `resource` and `request`, only on such a card (`400` on a card made from a card type, whose request is fixed); a changed `request` is re-bound as the editor like `params`. `models.PostIts` marshals `resource` to JSON as a string. `POST /post-its/preview` (`services/postits/preview.go`, the form's "Try request") runs such a request as the caller without saving or caching it: an editor of the board, the same `validateOneOff`, `CanBind` and SSRF-safe executer, 10 per minute per user (`429 rate_limited`), closed to tokens; it answers `{outputs}`, or `{response}` (the whole JSON, via the query `.`) when no `query` is sent, and fails with the card failure codes.

**Duplicating a card** (`services/postits/duplicate.go`): `POST /post-its/:id/duplicate` copies a card next to it (+40, +40) with its settings (maps cloned), title, type and style (`CardStyle.Patch()` through `StylePostIt`), and answers the new board entry (`201`). It is a creation: editors only (tokens too), the board's nodes turn and plan limit (`roomForCard`, shared with `CreatePostIt`), a card type still offered to the caller (`definition`), and the copy runs as the caller, so its bindings are re-checked with `CanBind`.

**Strands** (`models.Strand`, embedded in the board document): a link `source → target` between two cards plus an optional `models.StrandStyle` (`label` up to 80 characters of UTF-8 text on one line: no controls nor Unicode line/paragraph separators, `arrow: none|start|end|both`, `width: thin|normal|thick`, `color` from a fixed palette `gray|red|orange|yellow|green|blue|purple|pink`, so the frontend can draw each one legibly in both themes). Empty fields are the default (a plain gray line, how strands looked before styles existed) and are never stored. `POST /boards/:id/strands` takes the style with the link, `PATCH /boards/:id/strands/:strand` changes only the fields sent (an empty value resets one, `$unset` in Mongo) and answers the strand; editors only, `400 invalid_strand`, `404 strand_not_found`.

**Card styles** (`models.CardStyle`, inlined in the board's `BoardPostIt`, so live updates carry it): `color` from the strands' palette or `white` (the frontend picks a legible text colour from it, so text is not a field), `border: none|solid|dashed|dotted` with `border_width: thin|normal|thick` and a `border_color` of its own (same choices; empty follows the card's colour), `text_align: left|center|right` and `vertical_align: top|middle|bottom` (the vertical one shows on a card with a height of its own), and a free `width` (120–1600) and `height` (60–1200) in canvas pixels, each optional and rounded to whole pixels. Empty fields (zero for a size: that side follows the content) are the default, how cards looked before styles existed, and are never stored. `PATCH /post-its/:id/style` changes only the fields sent (an empty value or `0` resets one, `$unset` in Mongo) and answers the resulting style; editors only (tokens too), `400 invalid_card_style`, `404` otherwise. The MCP server only sets `color` (`consolidate`, `perceive`, `reconsolidate`) and never reads it back; it ignores the rest on purpose: they are only how the board looks. A strand's colour and width are likewise set (`associate`) but never read back.

**Post-it templates** (formerly "custom well-knowns"; `models.PostitTemplate`, collection `postit_templates`, renamed from `custom_well_knowns` by `-migrate`, `services/postittemplates`): card types any user defines, distinct from the platform's well-known catalogue, in one language (single `name`, `label`, `placeholder`, `example`; `AsWellKnown()` copies it into the catalogue's en/es shape so `Instantiate`/`Validate` are shared). Key `custom_<32 hex>` (the prefix predates the rename and stays: cards store it in `well_known`), generated by the server (the catalogue refuses that prefix). Scope `{kind: user|board|org, owner}`: user → only that user sees, uses (on any board they edit) and manages it; board → everyone on the board sees it, editors use and manage it; org → members see it and use it on the org's boards, admins manage it. Listed and created at `/{users,boards,orgs}/:id/postit-templates`, read/replaced/deleted at `/postit-templates/:key` (`/users/me/…` names the caller, for the MCP server, which only holds a token); strangers get `404`, an invalid one `400 invalid_postit_template`, at most 50 per scope (`409 limit_reached`), always a request (no static ones), never system secrets. `GET /boards/:id/postit-templates/usable` is what a board needs: the usable ones (`usable: true`) plus any its cards were made from (`usable: false`, e.g. another member's own template, so the card renders and its settings can be edited). `CreatePostIt` sends `custom_` keys to `Usable` (scope must be the caller, this board or the board's org). Delete is a hard delete: cards keep running on their copy but can no longer be edited. Deleting a board or an org removes its templates (in the Mongo `DeleteBoard`/`DeleteOrg`).

**Secrets vault** (`services/secrets`): a secret is `(scope, name)` where `SecretScope{Kind: board|member|user|group|system, Owner}` (`member` owner is `<board>:<user>`: what one user keeps on one board for themselves, purged with the membership; `group` owner is the group id). Values are AES-GCM sealed with the scope's data key (`crypto.Keyring`), which is itself wrapped by the versioned master key ring in `SECRETS_MASTER_KEYS`. `ScopePolicy` (`policy.go`) is the only authorization seam: `CanManage`/`CanView` per scope (board scope: owner manages, editors view; member scope: that user, as editor) and `CanUse(principal, board, secret)` = the principal edits the board **and** the scope admits them **or** one of the secret's `Grants` (`{to: user|group|board, board?}`, stored in the clear) reaches them on that board. A viewer never binds, and demoting someone to viewer stops the cards that run as them (`403`). `ListUsable(principal, board)` is what a picker offers. The system scope is for platform admins only (`Principal.Admin`, seeded from `PLATFORM_ADMINS`), in the policy and on the routes; system secrets are never bindable nor shareable. An OAuth2 consent can only be finished (`/oauth2/callback`) by the user who started it. A request that finds another one renewing the same OAuth2 token (the Redis lock `oauth-refresh:<scope>:<name>`) re-reads the credential every 100 ms for up to 5 s (`REFRESH_WAIT`) instead of failing at once, then gives up with a retryable error. OAuth2 grants can be self-managed (user brings a client) or obtained through a platform **provider** (`models.OAuthProviders`; client id/secret stored as a system secret of kind `oauth2_client`, hydrated into the grant in memory only). Never return a secret value, a client secret or a token from any handler.

Adding a system secret, a provider or a well-known that needs one: see `.claude/tesis/operations.md` (local notes, not versioned).

## Architecture: Realtime

`realtime/` is a separate Node service, not part of the Go module.

- `mongo.ts` watches the `boards` collection with a change stream (`update` operations only, `fullDocument: updateLookup`). Needs a replica set.
- `socket.ts` runs socket.io at path `/ws`. A client connects with `?board=<id>&peer=<id>` and `auth: { token }` (the session's access token). The handshake middleware asks the backend `GET /boards/:id` with that token (`auth.ts`, `roleOn`): no `200` with a role, an outage included, refuses it with `unauthorized`. Node never verifies a JWT; it only reads `sub`/`exp` from a token the backend just accepted. A member joins the room `<board>`, receives `peers`, then `update` events `{ board, ts }` on every board change. A minute before the token expires the server emits `token_expiring`; the client answers `auth { token }` (same user), the role is checked again and the timer restarts. No answer within 30 s after expiry, or no role any more, and the server disconnects the socket, so a removed member is dropped at the next renewal at the latest.
- `redis.ts` keeps online peers in the hash `board:<id>:online`, peer → user (one entry per tab), expiring 20 min after the last join or renewal. It is the only presence writer.
- Neither a Redis nor a Mongo restart ends the process: the Redis client reconnects, and a change stream that gives up is reopened from the last change seen.
- Mouse cursors are peer-to-peer through PeerJS (`$modules/rtc.svelte.ts`), bootstrapped with the `peers` list from the socket.

## Architecture: Frontend

SvelteKit SPA (`ssr = false`, `prerender = false`). Svelte 5 **runes mode enforced** for all project files (`compilerOptions: { runes: true }`).

**Path aliases** (defined in `svelte.config.js`):

| Alias | Path |
|---|---|
| `$assets` | `src/lib/assets` |
| `$components` | `src/lib/components` |
| `$modules` | `src/lib/modules` |
| `$services` | `src/lib/services` |
| `$stores` | `src/lib/stores` |
| `$types` | `src/lib/types` |

**Key modules**:

- `$modules/api.svelte.ts` — HTTP helpers (`get`, `post`, `put`, `patch`, `del`) over one `request()`. Resolves relative paths against the page origin (see above), adds the session's `Authorization: Bearer`, renews once on a `401` (never for `/v1/auth/*`) and sends an expired session to `/login?next=`; `get` maps network errors to SvelteKit `error(503)`.
- `$modules/session.svelte.ts` — `session`: `user`, `status` (`unknown | anonymous | authenticated`), the access token in memory only. `bootstrap()` trades the httpOnly refresh cookie for a session once; `refresh()` is single-flight (Web Locks across tabs when available); `BroadcastChannel('tiu-session')` shares sign-in and sign-out between tabs.
- `$modules/locale.ts` — `switchLocale(locale)`: saves `locale` on a signed-in user (`PATCH /users/:id`, the language their mails arrive in) and updates `session.user`; it does not change the UI language (Paraglide's `setLocale`, which reloads, is called separately). `session.register` and `session.googleStart` send `getLocale()`.
- `$modules/realtime.svelte.ts` — `connect(board, user, onChange)`: opens the socket and the PeerJS mesh (`user` is only the cursor's name and picture; the socket knows the user from the token); used by `$layouts/BoardContent/Realtime.svelte`.
- `$modules/sockets.svelte.ts` — the board socket: sends `session.accessToken` on every handshake, answers `token_expiring` (renewing the session when its token is about to expire), reconnects when the server drops it and gives up after one refused handshake retried with a renewed session (the board keeps working without live updates).
- `$modules/rtc.svelte.ts` — PeerJS cursor sharing.
- `$modules/statefull.svelte.ts` — Preserves and restores arbitrary route state across navigation (`preserve` / `restore`), keyed by `[fromRoute][toRoute]`.
- `$services/{board,post-it,secrets,edge,auth,users,orgs,well-knowns}.ts` — Typed API calls per resource; `auth.ts` throws `AuthError` with the backend's `error` code (`$lib/auth/form.ts` turns it into a message). `secrets.ts` is scope-first (`boardScope`, `memberScope`, `pathOf(scope)`): list/put/delete, self-managed OAuth2 (`put_oauth2`, `authorize`), platform providers (`providers`, `connect`), and `usable(board)`. `post-it.ts` sends `bindings`. No service names the caller: the bearer token does.
- `$lib/secrets/{origin,binding}.ts` — Pure helpers behind the credential picker: where a usable secret comes from (`board | mine | profile | group | shared`) and what a card must send for the picked ones (`$NAME` + a binding for anything outside the board scope).
- `$stores/boards.ts`, `$stores/sidebar.ts`, `$stores/mouses.svelte.ts` — Board list, sidebar open/close, live cursors.
- `$stores/org.svelte.ts` — The user's organizations and the selected one (`"personal"` or an org id, kept in `localStorage` `tiu.org`). The header `OrgSwitcher` sets it, the sidebar shows only its boards (a board of an org the user is not in counts as personal), and new boards are created in it.
- `$types/api.ts` — API types (`Board`, `PostIt`, `Strand`, `SecretMeta`, `OAuth2Config`, `OAuthProvider`, ...).
- `$components/Nodes/node-map.ts` — Well-known key → hand-made Svelte node component; `nodeTypesFor()` falls back to `Nodes/Generic` for any other well-known. What each well-known is (names, parameter form, outputs) comes from `$stores/well-knowns.svelte.ts` (`GET /well-knowns`, loaded by `loadBoard`; `type: "secret"` parameters render a picker over the board's credentials). A well-known whose credential is the platform's declares no parameter.
- `$components/Share/ShareDialog.svelte` — Who is on a board: the owner adds people by email as editor or viewer, changes roles and removes them; anyone else sees the list and can leave. `Flow` hides the dock, dragging, connecting, deleting and the credentials for viewers (`role` comes from `GET /boards/:id`).
- `$components/Secrets/SecretsPanel.svelte` — Board credentials modal with two tabs, "Board" (shared with every member) and "Only mine" (the caller's member scope); same forms for API keys, self-managed OAuth2 and "Connect an account".
- Routes: group `(app)` (its `+layout.ts` bootstraps the session and redirects anonymous visitors to `/login?next=`; header with the user menu): `/` (board list), `/boards/[id]` and `/organizations/[orgId]/boards/[id]` (canvas: `Flow`, `Dock`, `DnDProvider`, `Realtime`; the view is keyed by the board id so navigating between boards remounts it), `/profile` (also the plan: current plan, change, cancel), `/billing/return` (Mercado Pago's return target: syncs the subscription), `/orgs` (list, create), `/orgs/[id]` (members and roles, rename, leave, delete), `/oauth2/callback` (provider redirect target; forwards `state`/`code` to the backend). Group `(auth)`: `/login`, `/register`, `/verify?token=`, `/forgot`, `/reset?token=`, `/auth/google/callback` (Google's redirect target; posts `code`/`state` to the backend, then goes to `next`). `/pricing` sits at the root (client-rendered, signed in or out): the plans from `GET /billing/plans` and the checkout.

After editing `messages/{en,es}.json` outside the Vite dev server, regenerate with `npx paraglide-js compile --project ./project.inlang --outdir ./src/lib/paraglide` before `pnpm check`.

**i18n**: Paraglide. Source messages in `frontend/messages/{en,es}.json`. Generated output in `src/lib/paraglide/`. Import messages as `import { m } from '$lib/paraglide/messages'`.

**UI library**: `@xyflow/svelte` for the board canvas. Component primitives in `$components/` (Button, Cursor, Divider, Drawer, Edges, Icon, Input, Modal, Nodes, OrgSwitcher, Secrets, Share, Switch, Toast). Styling via Tailwind CSS 4 + `clsx` + `tailwind-merge` (re-exported as `cn` from `$lib/utils.ts`).

## Svelte MCP (available in frontend/)

A Svelte MCP server is configured (`.mcp.json`). Use these tools when writing Svelte/SvelteKit code:

1. `list-sections` — discover available Svelte 5 / SvelteKit docs; call this first.
2. `get-documentation` — fetch full content for relevant sections.
3. `svelte-autofixer` — validate Svelte code; call until no issues remain before sending to user.
4. `playground-link` — generate playground link only on explicit user request, never when writing to project files.
