// Compares what an agent answers without memory, with its memories on a board
// (through the MCP server) and with every conversation in its context.
// See README.md.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SESSIONS, QUESTIONS, correct } from './cases.mjs';

const { MCP_URL = 'http://localhost/mcp', TOKEN, MODEL = 'claude-haiku-5-5', OUT = 'result.json', SAVE_OUT = 'save.json', CONDITION, MATCH = '', MCP_TOOLS } = process.env;
const [, , phase, arg] = process.argv;
const cwd = mkdtempSync(path.join(tmpdir(), 'memory-'));
const mcpConfig = path.join(cwd, 'mcp.json');
writeFileSync(mcpConfig, JSON.stringify({ mcpServers: { tiu: { type: 'http', url: MCP_URL, headers: { Authorization: `Bearer ${TOKEN}`, ...(MCP_TOOLS && { 'X-MCP-Tools': MCP_TOOLS }) } } } }));

const BASE = 'Sos el asistente de trabajo de una persona. Respondé en español, en una o dos oraciones. Si no tenés la información, decí "No lo sé" y no la inventes.';
const WITH_TOOLS = ' Tus memorias están en un grafo de conocimiento personal llamado "Faro", al que accedés con las herramientas.';
const SAVE = `Sos el asistente de trabajo de una persona y tu memoria entre conversaciones es un grafo de conocimiento personal llamado "Faro", al que accedés con las herramientas (creálo si no existe). Guardá de la conversación lo que pueda servir más adelante, relacioná las memorias entre sí, y si algo cambió, corregí la memoria que ya existe en vez de dejar la versión vieja.`;

function ask(prompt, system, tools) {
	const args = ['-p', '--model', MODEL, '--system-prompt', system, '--output-format', 'stream-json', '--verbose', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--disable-slash-commands', '--tools', ''];
	if (tools) args.push('--mcp-config', mcpConfig, '--allowedTools', 'mcp__tiu');
	return new Promise((resolve, reject) => {
		const child = execFile('claude', args, { cwd, maxBuffer: 1 << 26, timeout: 300_000, shell: false, env: { ...process.env, CLAUDECODE: '', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' } }, (err, stdout, stderr) => {
			try {
				// One event per line; the last is the result. Tool calls come in the
				// assistant's messages, so the run records which tools it used.
				const events = stdout.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
				const r = events.findLast((e) => e.type === 'result');
				const calls = events
					.filter((e) => e.type === 'assistant')
					.flatMap((e) => e.message?.content ?? [])
					.filter((c) => c.type === 'tool_use')
					.map((c) => `${c.name.replace(/^mcp__tiu__/, '')}(${JSON.stringify(c.input).slice(0, 120)})`);
				const u = r.usage ?? {};
				resolve({ text: r.result ?? '', error: r.is_error, turns: r.num_turns, ms: r.duration_ms, usd: r.total_cost_usd, input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), output: u.output_tokens ?? 0, calls });
			} catch {
				reject(new Error(`${err?.message ?? ''} ${stderr} ${stdout}`.slice(0, 600)));
			}
		});
		child.stdin.end(prompt);
	});
}

if (phase === 'save') {
	const saved = [];
	for (const [i, session] of SESSIONS.entries()) {
		const r = await ask(session, SAVE, true);
		saved.push({ session: i + 1, ...r });
		writeFileSync(SAVE_OUT, JSON.stringify({ model: MODEL, sessions: saved }, null, 1));
		console.log(`session ${i + 1}: ${r.turns} turns, ${r.input} input tokens, ${Math.round(r.ms / 1000)} s\n  ${r.calls.map((c) => c.split('(')[0]).join(' ')}`);
	}
} else if (phase === 'ask') {
	const runs = Number(arg ?? 1);
	const history = SESSIONS.map((s, i) => `Conversación ${i + 1}:\n${s}`).join('\n\n');
	const conditions = {
		'sin memoria': (q) => ask(q, BASE, false),
		'con tablero': (q) => ask(q, BASE + WITH_TOOLS, true),
		'todo el historial': (q) => ask(`Conversaciones anteriores con la persona:\n\n${history}\n\nPregunta: ${q}`, BASE, false)
	};
	const jobs = [];
	for (let run = 1; run <= runs; run++) for (const condition of CONDITION ? [CONDITION] : Object.keys(conditions)) for (const [id, q] of QUESTIONS.entries()) if (new RegExp(MATCH, 'i').test(q.ask)) jobs.push({ run, condition, id, q });
	const rows = [];
	await Promise.all(Array.from({ length: 5 }, async () => {
		for (let job; (job = jobs.shift()); ) {
			const r = await conditions[job.condition](job.q.ask).catch((e) => ({ text: '', error: String(e) }));
			const ok = !r.error && correct(job.q, r.text);
			rows.push({ run: job.run, condition: job.condition, id: job.id, kind: job.q.kind, ask: job.q.ask, ok, ...r });
			writeFileSync(OUT, JSON.stringify({ model: MODEL, rows }, null, 1));
		}
	}));
	summary(rows);
} else if (phase === 'summary') summary(JSON.parse(readFileSync(OUT, 'utf-8')).rows.map((r) => ({ ...r, ok: !r.error && correct(QUESTIONS[r.id], r.text) })));

function summary(rows) {
	const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
	for (const condition of [...new Set(rows.map((r) => r.condition))]) {
		const mine = rows.filter((r) => r.condition === condition);
		const kinds = [...new Set(mine.map((r) => r.kind))].map((k) => { const of = mine.filter((r) => r.kind === k); return `${k} ${of.filter((r) => r.ok).length}/${of.length}`; });
		console.log(`${condition}: ${mine.filter((r) => r.ok).length}/${mine.length} | ${kinds.join(', ')} | median ${median(mine.map((r) => r.ms ?? 0))} ms, ${median(mine.map((r) => r.input ?? 0))} input tokens | errors ${mine.filter((r) => r.error).length}`);
	}
}
