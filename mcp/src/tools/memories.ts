import type { Board } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { lines } from "../modules/memory";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    id: id("The memory PKG ID"),
};

export const metadata: ToolMetadata = {
    name: "memories",
    description:
        "Lists every memory of a PKG as `id - memory`. To answer a question, prefer recall; use this to review a whole PKG.",
    annotations: {
        title: "Retrieve all the memories from a personal knowledge graph",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
    },
};

export default async function ({ id }: InferSchema<typeof schema>) {
    const res = await api.get(`/v1/boards/${id}`);
    const board = (await res.json()) as Board;

    return (await lines(board.postits)).join("\n");
}
