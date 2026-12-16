import type { BoardPostIt } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { freeSpot } from "../modules/place";

import { z } from "zod";

import { COLORS, isId } from "../modules/fields";
import { pkgFor } from "../modules/pkgs";

// A related memory: an existing one by ID, or "#n" for the n-th memory saved
// in the same call, so a whole conversation fits in one call.
const ref = z
    .string()
    .trim()
    .refine(
        (value) => isId(value) || /^#[1-9]\d*$/.test(value),
        "A memory ID, or #n",
    );

const memory = z.object({
    title: z.string().trim().min(1).max(128),
    description: z.string().trim().min(1).describe("Basic Markdown allowed"),
    relevant: z
        .array(ref)
        .default([])
        .describe("Related memories: IDs, or #n for the n-th one in this call"),
    label: z
        .string()
        .trim()
        .max(80)
        .optional()
        .describe('Names its relations, read from it, e.g. "depends on"'),
    color: z.enum(COLORS).optional().describe("Card color"),
});

export const schema = {
    pkg: z
        .string()
        .trim()
        .min(1)
        .describe("The PKG's name or id; a new name creates it"),
    memories: z.array(memory).min(1).max(20).describe("Memories to save"),
};

export const metadata: ToolMetadata = {
    name: "consolidate",
    description:
        "Saves text memories, related to each other and to existing ones, in one call: send everything worth keeping from a conversation together. Takes the PKG by name, so there is no need to list or create it first. Keep each memory short and specific; split big topics.",
    annotations: {
        title: "Consolidate memories",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
    },
};

export default async function ({ pkg, memories }: InferSchema<typeof schema>) {
    const board = await pkgFor(pkg, true);
    if (typeof board === "string") return board;
    const board_id = board.id;
    const taken = board.postits.map((p) => p.position);

    for (const [index, item] of memories.entries()) {
        const late = item.relevant.find(
            (r) => r.startsWith("#") && Number(r.slice(1)) > memories.length,
        );
        if (late)
            return `Memory ${index + 1} names ${late}, but only ${memories.length} are sent.`;
    }

    // One by one, so each takes the next free cell and #n is known.
    const created: string[] = [];
    for (const item of memories) {
        const posted = await api.post("/v1/post-its", {
            board: board_id,
            title: { text: item.title, vars: false },
            well_known: "static_card",
            params: { text: item.description },
        });
        const postit = (await posted.json()) as BoardPostIt;
        const spot = freeSpot(taken);
        taken.push(spot);
        await api.patch(`/v1/post-its/${postit.id}/position`, spot);
        if (item.color) {
            await api.patch(`/v1/post-its/${postit.id}/style`, {
                color: item.color,
            });
        }
        created.push(postit.id);
    }

    const resolve = (r: string) =>
        r.startsWith("#") ? created[Number(r.slice(1)) - 1] : r;
    const strands = memories.flatMap((item, index) =>
        item.relevant
            .map(resolve)
            .filter((target) => target !== created[index])
            .map((target) => ({
                source: created[index],
                target,
                ...(item.label && { label: item.label, arrow: "end" }),
            })),
    );
    await Promise.all(
        strands.map((strand) =>
            api.post(`/v1/boards/${board_id}/strands`, strand),
        ),
    );

    return [
        `Saved ${created.length} memories, ${strands.length} relations, in ${board.name} (${board_id}):`,
        ...memories.map((item, i) => `#${i + 1} ${created[i]} - ${item.title}`),
    ].join("\n");
}
