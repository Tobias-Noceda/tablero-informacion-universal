import type { Board, BoardPostIt, PostItSettings } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { dataOf, lines, titleOf } from "../modules/memory";
import { describeRequest } from "../modules/live";
import { relation } from "../modules/strands";

import { idOf, PKG } from "../modules/pkgs";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    pkg: z.string().trim().min(1).describe(PKG),
    ids: z
        .array(id("A memory ID"))
        .min(1)
        .max(10)
        .describe("The memories to get, all in one call"),
};

export const metadata: ToolMetadata = {
    name: "retrieve",
    description:
        "Gets memories in full, several in one call: its current data, how a live memory reads its source (credentials only as $NAME), and its related memories. A relation reads → this memory points to it, ← it points here, ↔ both ways, — undirected, then its label.",
    annotations: {
        title: "Retrieve memories",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
    },
};

// One memory in full, as the agent reads it.
async function describe(board: Board, postit: BoardPostIt) {
    const postit_id = postit.id;

    const data = await dataOf(postit_id);
    const title = await titleOf(postit, data);

    // How a live memory reads; a note or a card type has nothing to show.
    const settings = await api
        .get(`/v1/post-its/${postit_id}/settings`)
        .then((res) => res.json() as Promise<PostItSettings>)
        .catch(() => null);
    const reads = settings && describeRequest(settings);

    // The other end of every strand touching this memory, with how it reads.
    const relations = new Map<string, string>();
    for (const strand of board.strands) {
        const other =
            strand.source === postit_id
                ? strand.target
                : strand.target === postit_id
                  ? strand.source
                  : null;
        if (other) relations.set(other, relation(strand, postit_id));
    }

    const related_postits = board.postits.filter((p) => relations.has(p.id));
    const related = (await lines(related_postits)).map(
        (line, i) => `${relations.get(related_postits[i].id)} ${line}`,
    );

    return `[${postit_id}] ${JSON.stringify(title)}

Data: ${JSON.stringify(data)}
${
    reads
        ? `
How it reads:
${reads}
`
        : ""
}
Related memories:
${related.join("\n") || "(none)"}
`;
}

export default async function ({ pkg, ids }: InferSchema<typeof schema>) {
    const board_id = await idOf(pkg);
    const res = await api.get(`/v1/boards/${board_id}`);
    const board = (await res.json()) as Board;

    const found = ids.flatMap((wanted) => {
        const postit = board.postits.find((p) => p.id === wanted);
        return postit ? [postit] : [];
    });
    if (!found.length) throw new Error("Those memories are not on this board.");

    const missing = ids.filter((wanted) => !found.some((p) => p.id === wanted));
    const blocks = await Promise.all(found.map((p) => describe(board, p)));
    return [
        ...blocks,
        ...(missing.length ? [`Not on this board: ${missing.join(", ")}`] : []),
    ].join("\n---\n");
}
