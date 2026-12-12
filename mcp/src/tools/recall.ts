import type { BoardPostIt, PostItSettings } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { pkgFor, plain } from "../modules/pkgs";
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
};

export const metadata: ToolMetadata = {
    name: "recall",
    description:
        "Answers from memory in one call: finds the memories of a PKG that match a question, with their current data and relations, and lists the titles of the rest. Use it first when asked about something you may have saved; it takes the PKG by name, so there is no need to list them. A PKG is only where memories are kept: the answer is in its memories, never the PKG itself.",
    annotations: {
        title: "Recall memories",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
    },
};

// How many titles of memories that do not match are listed, so a big PKG
// does not flood the agent's context.
const OTHERS_LISTED = 30;

// At most this many matching memories are shown in full.
const SHOWN = 8;

// Words too common to tell memories apart, in Spanish and English.
const COMMON = new Set(
    "que cual cuales quien quienes como donde cuando cuanto cuantos cuantas por para con sin del las los una uno unos unas este esta esto hoy hay son fue ser the and for with what which who how when where does from that this are was".split(
        " ",
    ),
);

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

// Where a live memory reads from and how often, in one line.
async function sourceOf(postit: string): Promise<string | null> {
    const settings = await api
        .get(`/v1/post-its/${postit}/settings`)
        .then((res) => res.json() as Promise<PostItSettings>)
        .catch(() => null);
    if (!settings?.resource) return null;
    const host = URL.canParse(settings.resource)
        ? new URL(settings.resource).host
        : settings.resource;
    return `read from ${host} every ${settings.rate} s`;
}

export default async function ({ pkg, question }: InferSchema<typeof schema>) {
    const board = await pkgFor(pkg);
    if (typeof board === "string") return board;

    // The PKG's own name says nothing about which memory answers.
    const named = new Set(stems(board.name));
    const asked = new Set(stems(question).filter((word) => !named.has(word)));
    // How many of the question's words a memory has, each counted once, so a
    // long text that repeats them does not outrank a short title that answers.
    const matches = (text: string) =>
        new Set(stems(text).filter((word) => asked.has(word))).size;

    const memories = await Promise.all(
        board.postits.map(async (postit: BoardPostIt) => {
            // A note's text costs nothing to read. A live memory runs its
            // request, so it runs only when its title is on the question.
            const live = postit.type !== "static_card";
            const data =
                live && !matches(postit.title.text)
                    ? null
                    : await dataOf(postit.id).catch(() => null);
            const title =
                live && !data
                    ? postit.title.text
                    : await titleOf(postit, data ?? undefined);
            const score = matches(`${title} ${valuesOf(data)}`);
            const reads = live && score > 0 ? await sourceOf(postit.id) : null;
            return { postit, data, title, score, reads };
        }),
    );

    const titles = new Map(memories.map((m) => [m.postit.id, m.title]));
    // In full: the best matches, and those that match half as well.
    const best = Math.max(0, ...memories.map((m) => m.score));
    const ranked = memories
        .filter((m) => m.score > 0 && m.score * 2 >= best)
        .sort((a, b) => b.score - a.score)
        .slice(0, SHOWN);
    const shown = new Set(ranked.map((m) => m.postit.id));

    const blocks = ranked.map(({ postit, data, title, reads }) => {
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
            ...(reads ? [`  Live: ${reads}`] : []),
            ...(relations.length ? [`  Related: ${relations.join("; ")}`] : []),
        ].join("\n");
    });

    const others = memories.filter((m) => !shown.has(m.postit.id));
    const rest = others
        .slice(0, OTHERS_LISTED)
        .map((m) => `[${m.postit.id}] ${m.title}`);
    const unlisted = others.length - rest.length;

    return [
        `${board.name}: ${board.postits.length} memories.`,
        blocks.length
            ? `Matching "${question}":\n${blocks.join("\n")}`
            : `Nothing saved matches "${question}". These titles are every memory: if none answers it, you do not know.`,
        rest.length ? `Other memories:\n${rest.join("\n")}` : "",
        unlisted
            ? `${unlisted} more not listed: ask again with other words, or use memories.`
            : "",
    ]
        .filter(Boolean)
        .join("\n\n");
}
