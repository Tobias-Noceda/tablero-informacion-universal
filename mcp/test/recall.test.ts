import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";

import { fakeBackend, type Backend } from "./support/backend.ts";

import { idOf } from "../src/modules/pkgs.ts";
import recall from "../src/tools/recall.ts";
import { freeSpot } from "../src/modules/place.ts";

const BOARD = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const card = (id: string, text: string, vars = false) => ({
    id,
    type: "static_card",
    title: { text, vars },
    position: { x: 0, y: 0 },
});

const board = {
    id: BOARD,
    name: "Faro",
    postits: [
        card(A, "Equipo de Faro"),
        card(B, "Primera entrega: 11 de abril"),
        card(C, "Incidencias abiertas: {{abiertas}}", true),
    ],
    strands: [
        { id: "s", source: B, target: A, arrow: "end", label: "depende de" },
    ],
};

const data: Record<string, unknown> = {
    [A]: { text: "Nadia lleva el backend y Camila el frontend." },
    [B]: { text: "Se corrió porque Termika tardó en dar la clave." },
    [C]: { abiertas: 7 },
};

let backend: Backend | undefined;
afterEach(() => {
    backend?.restore();
    backend = undefined;
});

function serve() {
    backend = fakeBackend({
        "GET /api/v1/boards": {
            json: [{ id: BOARD, name: "Faro", postits: [], strands: [] }],
        },
        [`GET /api/v1/boards/${BOARD}`]: { json: board },
        "GET /api/v1/post-its/*": (_, path) => ({
            json: data[path.split("/").pop()!],
        }),
    });
}

describe("recall", () => {
    it("finds the board by name and shows what matches, with its data and relations", async () => {
        serve();

        const out = await recall({
            pkg: "faro",
            question: "¿Quién lleva el frontend?",
        });

        assert.match(out, /^Faro: 3 memories\./);
        const [matching, rest] = out.split("Other memories:");
        assert.match(matching, new RegExp(`\\[${A}\\] Equipo de Faro`));
        assert.match(matching, /Camila el frontend/);
        assert.match(
            matching,
            new RegExp(
                `← "depende de" Primera entrega: 11 de abril \\[${B}\\]`,
            ),
        );
        assert.match(rest, /Incidencias abiertas: 7/);
    });

    it("matches across accents and word endings", async () => {
        serve();

        const out = await recall({
            pkg: BOARD,
            question: "las entregas",
        });

        assert.match(out.split("Other memories:")[0], /Primera entrega/);
    });

    it("lists every title when nothing matches, so no second call is needed", async () => {
        serve();

        const out = await recall({
            pkg: "Faro",
            question: "presupuesto",
        });

        assert.match(
            out,
            /Nothing saved matches "presupuesto". These titles are every memory/,
        );
        for (const id of [A, B, C]) assert.match(out, new RegExp(id));
    });

    it("names the PKGs there are when the one asked for does not exist", async () => {
        serve();

        const out = await recall({ pkg: "Otro", question: "algo" });

        assert.equal(out, 'There is no PKG called "Otro". Yours: Faro.');
    });
});

describe("freeSpot", () => {
    it("takes the first cell no card overlaps", () => {
        assert.deepEqual(freeSpot([]), { x: 0, y: 0 });
        assert.deepEqual(freeSpot([{ x: 10, y: 5 }]), { x: 360, y: 0 });
        assert.deepEqual(
            freeSpot([0, 360, 720, 1080].map((x) => ({ x, y: 0 }))),
            { x: 0, y: 160 },
        );
    });
});

describe("recall and live memories", () => {
    it("runs a live memory only when its title is on the question", async () => {
        const live = {
            ...card(C, "Incidencias abiertas: {{abiertas}}", true),
            type: "",
        };
        backend = fakeBackend({
            [`GET /api/v1/boards/${BOARD}`]: {
                json: { ...board, postits: [board.postits[0], live] },
            },
            "GET /api/v1/post-its/*": (_, path) => ({
                json: data[path.split("/").pop()!],
            }),
        });

        const unrelated = await recall({
            pkg: BOARD,
            question: "¿Quién lleva el frontend?",
        });
        assert.equal(backend.to(`GET /api/v1/post-its/${C}`).length, 0);
        assert.match(unrelated, /Incidencias abiertas: \{\{abiertas\}\}/);

        const asked = await recall({
            pkg: BOARD,
            question: "¿Cuántas incidencias hay?",
        });
        assert.equal(
            backend
                .to(`GET /api/v1/post-its/${C}`)
                .filter((c) => c.path.endsWith(C)).length,
            1,
        );
        assert.match(asked, /Incidencias abiertas: 7/);
    });

    it("says where a matching live memory reads from and how often", async () => {
        const live = {
            ...card(C, "Incidencias abiertas: {{abiertas}}", true),
            type: "",
        };
        backend = fakeBackend({
            [`GET /api/v1/boards/${BOARD}`]: {
                json: { ...board, postits: [live] },
            },
            [`GET /api/v1/post-its/${C}`]: { json: { abiertas: 7 } },
            [`GET /api/v1/post-its/${C}/settings`]: {
                json: {
                    id: C,
                    rate: 300,
                    resource: "http://incidencias.local:8080/estado?x=1",
                },
            },
        });

        const out = await recall({
            pkg: BOARD,
            question: "¿Cuántas incidencias hay?",
        });

        assert.match(
            out,
            /  Live: read from incidencias\.local:8080 every 300 s/,
        );
    });

    it("shows in full only what matches at least half as well as the best", async () => {
        const notes = [
            card(A, "Presupuesto inicial aprobado"),
            card(B, "Presupuesto"),
            card(C, "Aprobado"),
        ];
        backend = fakeBackend({
            [`GET /api/v1/boards/${BOARD}`]: {
                json: { ...board, postits: notes, strands: [] },
            },
            "GET /api/v1/post-its/*": { json: { text: "nada" } },
        });

        const out = await recall({
            pkg: BOARD,
            question: "presupuesto aprobado ejecutado inicial",
        });
        const [matching, others] = out.split("Other memories:");

        assert.match(matching, new RegExp(`\\[${A}\\]`));
        assert.doesNotMatch(matching, new RegExp(`\\[${C}\\]`));
        assert.match(others, new RegExp(`\\[${C}\\]`));
    });

    it("does not match a memory for carrying the PKG's name", async () => {
        serve();

        const out = await recall({
            pkg: "Faro",
            question: "¿Qué hay de Faro y el presupuesto?",
        });

        assert.match(out, /Nothing saved matches/);
    });

    it("lists at most 30 other titles and says how many are left", async () => {
        const many = Array.from({ length: 40 }, (_, i) =>
            card(
                `dddddddd-dddd-4ddd-8ddd-${String(i).padStart(12, "0")}`,
                `Nota ${i}`,
            ),
        );
        backend = fakeBackend({
            [`GET /api/v1/boards/${BOARD}`]: {
                json: { ...board, postits: many, strands: [] },
            },
            "GET /api/v1/post-its/*": { json: { text: "nada" } },
        });

        const out = await recall({
            pkg: BOARD,
            question: "presupuesto",
        });

        assert.equal(out.match(/\] Nota /g)?.length, 30);
        assert.match(out, /10 more not listed/);
    });
});

describe("recall scoring", () => {
    it("counts each word of the question once, so repeating it gains nothing", async () => {
        const notes = [
            card(A, "Endpoint de incidencias"),
            card(B, "Incidencias abiertas: 7"),
        ];
        backend = fakeBackend({
            [`GET /api/v1/boards/${BOARD}`]: {
                json: { ...board, postits: notes, strands: [] },
            },
            [`GET /api/v1/post-its/${A}`]: {
                json: {
                    text: "incidencias abiertas, incidencias abiertas, incidencias abiertas",
                },
            },
            [`GET /api/v1/post-its/${B}`]: { json: { text: "hoy" } },
        });

        const out = await recall({
            pkg: BOARD,
            question: "¿Cuántas incidencias abiertas hay?",
        });
        const [matching] = out.split("Other memories:");

        assert.match(matching, new RegExp(`\\[${A}\\]`));
        assert.match(matching, new RegExp(`\\[${B}\\]`));
    });
});

describe("a PKG by name", () => {
    it("takes an id as it is and a name whatever its case and accents", async () => {
        backend = fakeBackend({
            "GET /api/v1/boards": { json: [{ id: BOARD, name: "Fáro" }] },
            [`GET /api/v1/boards/${BOARD}`]: { json: board },
        });

        assert.equal(await idOf(BOARD), BOARD);
        assert.equal(backend.to("GET").length, 0);
        assert.equal(await idOf("faro"), BOARD);
        await assert.rejects(idOf("Otro"), /no PKG called "Otro". Yours: Fáro/);
    });
});
