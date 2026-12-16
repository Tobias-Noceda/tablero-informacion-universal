import type { Board, Strand } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { arrowFrom, strandBetween } from "../modules/strands";

import { idOf, PKG } from "../modules/pkgs";

import { z } from "zod";

import { id, STRAND_COLORS } from "../modules/fields";

export const schema = {
    pkg: z.string().trim().min(1).describe(PKG),
    id: id("The memory ID"),
    relevant: z.array(id("A memory ID")).describe("Related memories"),
    label: z
        .string()
        .trim()
        .max(80)
        .optional()
        .describe(
            'What relates them, read from this memory, e.g. "depends on". Unset keeps existing labels; empty removes them.',
        ),
    directed: z
        .boolean()
        .optional()
        .describe(
            "Whether it points from this memory to the related ones. Unset keeps existing directions; new ones are undirected.",
        ),
    color: z
        .enum(STRAND_COLORS)
        .optional()
        .describe("Line color; default gray"),
    width: z.enum(["thin", "normal", "thick"]).optional(),
};

export const metadata: ToolMetadata = {
    name: "associate",
    description:
        "Relates memories, optionally naming the relation and its direction. Relating them again updates the relation.",
    annotations: {
        title: "Associate memories",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
    },
};

type Style = Pick<Strand, "label" | "arrow" | "color" | "width">;

type Request = Pick<
    InferSchema<typeof schema>,
    "label" | "directed" | "color" | "width"
>;

// What an existing strand must change to match the request, if anything.
function restyle(
    strand: Strand,
    from: string,
    { label, directed, color, width }: Request,
) {
    const patch: Style = {};
    if (label !== undefined) patch.label = label;
    if (directed !== undefined)
        patch.arrow = directed ? arrowFrom(strand, from) : "none";
    if (color) patch.color = color;
    if (width) patch.width = width;
    return Object.keys(patch).length > 0 ? patch : null;
}

export default async function ({
    pkg,
    id,
    relevant,
    label,
    directed,
    color,
    width,
}: InferSchema<typeof schema>) {
    const board_id = await idOf(pkg);
    const res = await api.get(`/v1/boards/${board_id}`);
    const board = (await res.json()) as Board;

    let created = 0;
    let updated = 0;

    const promises = [...new Set(relevant)].map(async (target) => {
        const existing = strandBetween(board.strands, id, target);
        if (!existing) {
            created++;
            return api.post(`/v1/boards/${board_id}/strands`, {
                source: id,
                target,
                ...(label && { label }),
                ...(directed && { arrow: "end" }),
                ...(color && { color }),
                ...(width && { width }),
            });
        }

        const patch = restyle(existing, id, {
            label,
            directed,
            color,
            width,
        });
        if (!patch) return;
        updated++;
        return api.patch(
            `/v1/boards/${board_id}/strands/${existing.id}`,
            patch,
        );
    });

    await Promise.all(promises);

    return `Associated ${id} with ${relevant.join(", ")} (${created} new, ${updated} updated)`;
}
