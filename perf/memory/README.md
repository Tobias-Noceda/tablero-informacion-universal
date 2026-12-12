# Agent memory evaluation

How much an agent remembers of earlier conversations without memory, with its memories on a board (through the MCP server) and with every conversation in its context.

1. `save`: four conversations about a made-up project go to an agent, each in a session of its own, told only to keep on the board what may be useful later. The last one changes facts told before.
2. `ask`: 24 questions, each in a new session with no access to the conversations, under the three conditions. Kinds: facts, reasons, facts that changed, a value read from an outside source, and things never said (the right answer is "I don't know").

`cases.mjs` holds the conversations, the questions and what counts as right.

## Running

It needs the Docker stack with the e2e overlay (`frontend/e2e/README.md`), an access token of an account with API access (Pro or Max) and the `claude` command line, signed in: each answer is a real model call.

```bash
# The outside source the third conversation mentions: 12 now, 7 later.
docker run -d --name incidencias --network <project>_perf_source --ip 203.0.113.20 node:24-alpine node -e '
  let n = 12;
  require("http").createServer((q, r) => {
    const m = q.url.match(/set\/(\d+)/); if (m) n = +m[1];
    r.setHeader("content-type", "application/json"); r.end(JSON.stringify({ abiertas: n }));
  }).listen(8080)'

export TOKEN=tiu_pat_...
node run.mjs save
docker exec incidencias node -e 'fetch("http://localhost:8080/set/7")'
# Wait for the live card's refresh interval (the agent picks it), as a later conversation would.
OUT=result.json node run.mjs ask 3        # three times each question
OUT=result.json node run.mjs summary
CONDITION="con tablero" MATCH="fecha vigente" node run.mjs ask 3   # one question, one condition
```

`MODEL` (default `claude-haiku-5-5`) and `MCP_URL` (default `http://localhost/mcp`) change the model and the server, and `MCP_TOOLS=memory` asks the server for the memory tools only. Read the wrong answers by hand: the checks are patterns.
