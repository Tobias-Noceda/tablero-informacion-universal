import type { BoardPostIt } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    id: id("The memory ID"),
    title: z
        .string()
        .trim()
        .min(1)
        .max(128)
        .optional()
        .describe("The memory title"),
    description: z
        .string()
        .trim()
        .optional()
        .describe("The memory description"),
};

export const metadata: ToolMetadata = {
    name: "reconsolidate",
    description:
        "Updates a text memory. When something changed, correct its memory instead of saving another.",
    annotations: {
        title: "Reconsolidate a memory",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
    },
};

export default async function ({
    id,
    title,
    description,
}: InferSchema<typeof schema>) {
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

    return "Memory updated";
}
