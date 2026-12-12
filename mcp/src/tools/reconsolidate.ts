import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";

import { z } from "zod";

import { id } from "../modules/fields";

const change = z.object({
    id: id("The memory ID"),
    title: z.string().trim().min(1).max(128).optional(),
    description: z.string().trim().optional(),
});

export const schema = {
    memories: z
        .array(change)
        .min(1)
        .max(20)
        .describe("Each memory to change, with only what changes"),
};

export const metadata: ToolMetadata = {
    name: "reconsolidate",
    description:
        "Updates text memories, all in one call. When something changed, correct its memory instead of saving another.",
    annotations: {
        title: "Reconsolidate memories",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
    },
};

async function update({ id, title, description }: z.infer<typeof change>) {
    if (title) {
        await api.patch(`/v1/post-its/${id}/title`, {
            title: { text: title, vars: false },
        });
    }
    if (description) {
        await api.patch(`/v1/post-its/${id}/settings`, {
            params: { text: description },
        });
    }
}

// One memory that cannot be changed does not stop the others: the answer
// says which ones failed and why.
export default async function ({ memories }: InferSchema<typeof schema>) {
    const results = await Promise.allSettled(memories.map(update));
    const failed = results.flatMap((result, i) =>
        result.status === "rejected"
            ? [`${memories[i].id}: ${(result.reason as Error).message}`]
            : [],
    );
    const updated = memories.length - failed.length;
    return [
        `Updated ${updated} of ${memories.length} memories.`,
        ...failed,
    ].join("\n");
}
