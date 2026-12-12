import type { Board } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";

import { idOf, PKG } from "../modules/pkgs";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    pkg: z.string().trim().min(1).describe(PKG),
    memory_id_1: id("One memory ID"),
    memory_id_2: id("Other memory ID"),
};

export const metadata: ToolMetadata = {
    name: "dissociate",
    description: "Removes the relation between two memories.",
    annotations: {
        title: "Dissociate two memories",
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
    },
};

export default async function ({
    pkg,
    memory_id_1,
    memory_id_2,
}: InferSchema<typeof schema>) {
    const board_id = await idOf(pkg);
    const res = await api.get(`/v1/boards/${board_id}`);
    const board = (await res.json()) as Board;

    const promises = board.strands
        .filter(
            ({ source, target }) =>
                (source === memory_id_1 && target === memory_id_2) ||
                (source === memory_id_2 && target === memory_id_1),
        )
        .map((s) => api.del(`/v1/boards/${board_id}/strands/${s.id}`));

    await Promise.all(promises);

    return `Dissociated ${memory_id_1} from ${memory_id_2}`;
}
