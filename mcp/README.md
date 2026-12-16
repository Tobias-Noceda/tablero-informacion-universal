# MCP server

An [xmcp](https://xmcp.dev) server (Streamable HTTP, `/mcp`) that lets an agent keep its memories on a user's boards ("PKGs", personal knowledge graphs):

| Tool | What it returns |
|---|---|
| `list_pkgs` | Every board the user can see (`id - organization - name`) |
| `create_pkg` / `delete_pkg` | Create or delete a board |
| `recall` | Answers from memory in one call: finds the post-its of a board (by name or id) that match a question, with their data, relations and, for a live one, where and how often it reads; shows in full those that share at least half as many of the question's words as the best, and lists the titles of the rest |
| `memories` | The post-its of one board (`id - title`) |
| `retrieve` | Up to 10 post-its in one call, each with its title, its data, how it reads when it is a live memory (method, address, query string, headers, body and the expression behind each value, credentials only as `$NAME`) and the post-its connected to it, each with the relation's direction (`→` `←` `↔` `—`) and label |
| `consolidate` | Save several text memories (`static_card`s) in one call, related to each other (`#n` names the n-th one of the call) and to existing ones, each in the first free cell of a grid so they never overlap; a PKG name nobody has creates it; each may have a card `color` |
| `perceive` | Save a live memory: a card with its own GET or POST request (an http(s) address, a POST's JSON `body` of at most 16 KB, `json` read with jq or `html` read with CSS selectors, optional headers and query parameters, a refresh rate) that reads the address once and answers what it read; a read that fails keeps nothing. It may have a card `color`. A header, query or body value written as `$NAME` uses the board credential of that name, so secrets never go through the agent |
| `reconsolidate` | Change the title, text or card `color` (`none` removes it) of several memories in one call; one that cannot be changed does not stop the others |
| `associate` | Connect a memory to others, optionally with a label, a direction, a line `color` and a `width`; an existing connection is updated, never duplicated |
| `dissociate` | Remove the connection between two memories |
| `forget` | Delete a memory |

The memory tools take the PKG by name or id (`pkg`), so an agent need not list them first.

## Keeping it small

The name, description and parameters of every tool reach the agent on every turn, and each turn re-reads everything before it. So descriptions are short, ids are checked in code instead of declared as a pattern (`src/modules/fields.ts`: the pattern would travel with every id field), and `recall` answers a question in one call instead of listing, then reading. `test/tool-size.test.ts` fails when the definitions together pass their budget. The listing also drops the `$schema` xmcp repeats on every parameter (`src/middleware.ts`), and a client that sends `X-MCP-Tools: memory` gets only the memory tools: the card type tools are the heaviest and a memory agent never uses them. They still answer when called.

Measured with `perf/memory` (Claude Haiku 5.5, 216 answers each):

| | Definitions | Turns | Input tokens per answer | Right answers |
|---|---|---|---|---|
| Before | 27,100 characters | 4 | 48,400 | 65 of 72 |
| `recall`, shorter descriptions | 20,400 | 2 | 18,000 | 67 of 72 |
| No repeated `$schema` (all tools) | 17,100 | | | |
| `X-MCP-Tools: memory` | 10,800 | 2 | 11,000 | 69 of 72 |
| Batch `consolidate`, PKG by name, shorter `perceive` | 10,400 | 2 | 10,000 | 70 of 72 |
| Batch `reconsolidate` and `retrieve`, `recall` without `limit` | 10,500 | 2 (never more than 3) | 9,900 | 71 of 72 |

The last three rows were measured with the case reworded (see `perf/memory/cases.mjs`); the one before on the same wording gave 10,400 tokens and 68 of 72. Saving the four conversations went from 95,700 input tokens and 31 turns to 69,000 to 85,000 (the mean of three saves in two rounds; one conversation alone varies from 20,000 to 40,000).

Every request needs `Authorization: Bearer <token>`. The server forwards it unchanged to the backend, which decides what the caller may see. Nothing is stored here. For how this could grow into OAuth for non-technical users, see `AUTH.md`.

## Card types

Besides memories, an agent can set up **card types** (post-it templates) for its person or for a board: a ready-made card for an API it knows, which the person then adds from the cards sidebar filling in only its fields. A credential field is an empty slot each person fills with one of their own stored credentials, so a card type never holds a secret.

- `try_request` makes a request once, as a card would, and answers its whole JSON (cut when long) without saving anything, to write jq expressions against the real answer (`POST /post-its/preview`, a few per minute).
- `create_card_type` sets one up (`/users/me/postit-templates`, or a board's): URL, `GET` or `POST` with a JSON `body`, query string and headers (values may use a field as `$name`; in the body, a whole string value), the values it shows (jq or CSS) and the fields it asks for (`text`, `number`, `date`, `datetime`, `credential`). A `$name` no field declares is refused before asking the board; the board's own explanation of an invalid one is passed on.
- `list_card_types` lists the person's own, or what a board may use; `delete_card_type` removes one.

## Tokens (developers)

1. Sign in to the app and open **Profile → Developer access tokens**.
2. Create a token (7, 15 or 30 days; 15 by default). It is shown **once**.
3. Add the server to your client, e.g. Claude Code:
   ```bash
   claude mcp add --transport http tiu http://localhost/mcp --header "Authorization: Bearer tiu_pat_…"
   ```
   Add `--header "X-MCP-Tools: memory"` for an agent that only keeps memories (see below).
   Or any client that takes JSON:
   ```json
   { "mcpServers": { "tiu": { "url": "http://localhost/mcp", "headers": { "Authorization": "Bearer tiu_pat_…" } } } }
   ```

Tokens reach only boards and cards (`middleware.RestrictAccessTokens`): the reads, plus creating, editing and deleting boards, cards and strands, with the user's board roles. Secrets, sharing, organizations, tokens and system routes answer `403 token_not_allowed`. Revoking one in the profile stops it on its next request.

Tokens need a Pro or Max plan on the account that created them: on Free, creating one and using an existing one both answer `402 plan_limit` (`limit: "api_access"`), which the server reports as a readable tool error. Any other `402 plan_limit` (for example the card limit of the board's plan) is reported the same way.

## Running

- **Docker**: `docker compose up --build` from the repo root; the ALB routes `/mcp` here.
- **Alone**: `pnpm install`, then `pnpm dev` (or `pnpm build && pnpm start`). Listens on `0.0.0.0:3001/mcp`. `API_URL` is the backend's **origin**: the server adds `/api` (`http://localhost` for the Docker stack, `http://localhost:31126` for a backend run by hand).

`pnpm test` runs the unit tests in `test/` (`node --test`, Node strips the types; they stay out of `src/` so the xmcp build does not compile them).

- Every tool has tests in `test/tools.test.ts` (the card type tools in `test/card-type-tools.test.ts`, their helpers in `test/card-types.test.ts`): they call it directly against a stand-in board service (`test/support/backend.ts` replaces `fetch` and records each request) and check what it asked for and what it answered. `test/api.test.ts` covers what the agent reads when the backend refuses.
- `test/support/hooks.mjs` lets plain `node --test` load the tools: it adds the `.ts` the sources leave out and swaps `xmcp/headers`, which only works inside a request xmcp serves, for a stand-in whose bearer the tests set. Code in `src/` must stay strippable (no parameter properties, enums or namespaces).
- `test/e2e.test.ts` talks to a running server as a client would (JSON-RPC over HTTP) and walks a board through every memory tool and the card type tools, creating and deleting its own board. The card type steps fetch the fake source of `perf/docker-compose.perf.yaml` (start the stack with it, or set `MCP_E2E_SOURCE` to a JSON URL the backend can reach). It is skipped unless `MCP_E2E_URL` (e.g. `http://localhost/mcp` behind the Docker ALB) and `MCP_E2E_TOKEN` (a `tiu_pat_` of a Pro or Max account) are set.

To try it without an agent: `npx @modelcontextprotocol/inspector`, transport "Streamable HTTP", URL `http://localhost/mcp`, header `Authorization: Bearer tiu_pat_…`.
