import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    id: id("The memory PKG ID"),
};

export const metadata: ToolMetadata = {
    name: "delete_pkg",
    description:
        "Deletes a PKG and its memories.",
    annotations: {
        title: "Delete a personal knowledge graphs you have access to",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
    },
};

export default async function ({ id }: InferSchema<typeof schema>) {
    await api.del(`/v1/boards/${id}`);
    return "PKG deleted";
}
