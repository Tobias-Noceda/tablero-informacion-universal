import type { Board, BoardPostIt } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { isId } from "../modules/fields";
import { dataOf, titleOf } from "../modules/memory";
import { relation } from "../modules/strands";

import { z } from "zod";

export const schema = {
    pkg: z.string().trim().min(1).describe("The PKG's name or id"),
    question: z
        .string()
        .trim()
        .min(1)
        .describe("What you want to remember, in your own words"),
    limit: z
        .int()
        .min(1)
        .max(20)
        .default(6)
        .describe("How many matching memories to show in full"),
};

export const metadata: ToolMetadata = {
    name: "recall",
    description:
        "Answers from memory in one call: finds the memories of a PKG that match a question, with their current data and relations, and lists the titles of the rest. Use it first when asked about something you may have saved.",
    annotations: {
        title: "Recall memories",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
    },
};

// Words too common to tell memories apart, in Spanish and English.
const COMMON = new Set(
    "que cual cuales quien quienes como donde cuando cuanto cuantos cuantas por para con sin del las los una uno unos unas este esta esto hoy hay son fue ser the and for with what which who how when where does from that this are was".split(
        " ",
    ),
);

const plain = (text: string) =>
    text
        .normalize("NFD")
        .replace(/\p{Mn}/gu, "")
        .toLowerCase();

// The words of a text, cut to their first five letters so that plural and
// singular, or noun and verb, still meet ("entregas" and "entrega").
const stems = (text: string) =>
    plain(text)
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word.length > 2 && !COMMON.has(word))
        .map((word) => word.slice(0, 5));

const valuesOf = (data: unknown): string =>
    data === null || data === undefined
        ? ""
        : typeof data === "object"
          ? Object.values(data).map(valuesOf).join(" ")
          : String(data);

async function boardFor(pkg: string): Promise<Board | string> {
    if (isId(pkg)) {
        const res = await api.get(`/v1/boards/${pkg}`);
        return (await res.json()) as Board;
    }
    const res = await api.get("/v1/boards");
    const boards = (await res.json()) as Board[];
    const found = boards.find((b) => plain(b.name) === plain(pkg));
    if (!found) {
        const names = boards.map((b) => b.name).join(", ") || "none";
        return `There is no PKG called "${pkg}". Yours: ${names}.`;
    }
    const full = await api.get(`/v1/boards/${found.id}`);
    return (await full.json()) as Board;
}

export default async function ({
    pkg,
    question,
    limit,
}: InferSchema<typeof schema>) {
    const board = await boardFor(pkg);
    if (typeof board === "string") return board;

    const asked = new Set(stems(question));
    const memories = await Promise.all(
        board.postits.map(async (postit: BoardPostIt) => {
            const data = await dataOf(postit.id).catch(() => null);
            const title = await titleOf(postit, data ?? undefined);
            const words = stems(`${title} ${valuesOf(data)}`);
            const score = words.filter((word) => asked.has(word)).length;
            return { postit, data, title, score };
        }),
    );

    const titles = new Map(memories.map((m) => [m.postit.id, m.title]));
    const ranked = memories
        .filter((m) => m.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    const shown = new Set(ranked.map((m) => m.postit.id));

    const blocks = ranked.map(({ postit, data, title }) => {
        const relations = board.strands.flatMap((strand) => {
            const other =
                strand.source === postit.id
                    ? strand.target
                    : strand.target === postit.id
                      ? strand.source
                      : null;
            return other
                ? [
                      `${relation(strand, postit.id)} ${titles.get(other)} [${other}]`,
                  ]
                : [];
        });
        return [
            `[${postit.id}] ${title}`,
            `  Data: ${JSON.stringify(data)}`,
            ...(relations.length ? [`  Related: ${relations.join("; ")}`] : []),
        ].join("\n");
    });

    const rest = memories
        .filter((m) => !shown.has(m.postit.id))
        .map((m) => `[${m.postit.id}] ${m.title}`);

    return [
        `${board.name}: ${board.postits.length} memories.`,
        blocks.length
            ? `Matching "${question}":\n${blocks.join("\n")}`
            : `None matches "${question}"; check the titles below.`,
        rest.length ? `Other memories:\n${rest.join("\n")}` : "",
    ]
        .filter(Boolean)
        .join("\n\n");
}
