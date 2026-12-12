import type { BoardPostIt } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { placeOn } from "../modules/place";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    board_id: id("The memory PKG ID"),
    title: z.string().trim().min(1).max(128).describe("The memory title"),
    description: z.string().trim().min(1).describe("The memory description, which may be basic Markdown (headings, bold, italic, lists, images)"),
    relevant: z.array(id("A memory ID")).describe("Related memories to this memory"),
    position: z
        .object({
            x: z.number().describe("X coordinate"),
            y: z.number().describe("Y coordinate"),
        })
        .optional()
        .describe("Where to put it, in pixels; leave it out to place it next to the others"),
};

export const metadata: ToolMetadata = {
    name: "consolidate",
    description:
        "Saves a text memory, related to others. Keep each memory short and specific, and split big topics. Leave position out to place it next to the others.",
    annotations: {
        title: "Consolidate a memory",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
    },
};

export default async function ({
    board_id,
    title,
    description,
    relevant,
    position,
}: InferSchema<typeof schema>) {
    const res = await api.post("/v1/post-its", {
        board: board_id,
        title: { text: title, vars: false },
        well_known: "static_card",
        params: {
            text: description,
        },
    });

    const postit = (await res.json()) as BoardPostIt;

    await api.patch(`/v1/post-its/${postit.id}/position`, await placeOn(board_id, position));

    const promises = relevant.map((target) =>
        api.post(`/v1/boards/${board_id}/strands`, {
            source: postit.id,
            target,
        }),
    );

    await Promise.all(promises);

    return `Created memory ${postit.id}`;
}
