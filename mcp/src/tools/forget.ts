import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    id: id("The memory ID"),
};

export const metadata: ToolMetadata = {
    name: "forget",
    description:
        "Deletes a memory that is wrong or no longer useful.",
    annotations: {
        title: "Forget a memory from a personal knowledge graph",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
    },
};

export default async function ({ id }: InferSchema<typeof schema>) {
    await api.del(`/v1/post-its/${id}`);
    return "Memory deleted";
}
