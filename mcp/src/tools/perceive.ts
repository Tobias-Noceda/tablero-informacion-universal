import type { BoardPostIt, PostItData } from "../types/api";

import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { placeOn } from "../modules/place";
import {
    credentialsOf,
    describeData,
    liveCardBody,
    MAX_REQUEST_BODY,
    requestBody,
} from "../modules/live";

import { idOf, PKG } from "../modules/pkgs";

import { z } from "zod";

import { COLORS, id } from "../modules/fields";

const fields = z
    .record(z.string().trim().min(1), z.string())
    .refine((map) => Object.keys(map).length <= 20, "At most 20 entries");

export const schema = {
    pkg: z.string().trim().min(1).describe(PKG),
    title: z
        .string()
        .trim()
        .min(1)
        .max(128)
        .describe("Title; may show read values as {{name}}"),
    url: z
        .url({ protocol: /^https?$/ })
        .describe("http(s) address, no query string"),
    method: z
        .enum(["GET", "POST"])
        .default("GET")
        .describe("POST only for JSON-body APIs"),
    body: z
        .unknown()
        .optional()
        .describe(
            'POST only: JSON body, max 16 KB; "$NAME" uses a board credential',
        ),
    response: z
        .enum(["json", "html"])
        .default("json")
        .describe("json (jq) or html (CSS selectors)"),
    query: fields
        .refine(
            (map) => Object.keys(map).length > 0,
            "At least one value to read",
        )
        .describe("Values to keep, by name: jq path or CSS selector"),
    queries: fields
        .optional()
        .describe("Query parameters; $NAME uses a board credential"),
    headers: fields
        .optional()
        .describe("Headers; $NAME uses a board credential"),
    rate: z
        .int()
        .min(6)
        .max(86400)
        .default(300)
        .describe("Seconds between reads"),
    relevant: z
        .array(id("A memory ID"))
        .default([])
        .describe("Related memories"),
    position: z
        .object({
            x: z.number().describe("X coordinate"),
            y: z.number().describe("Y coordinate"),
        })
        .optional()
        .describe("Pixels; omit to auto-place"),
    color: z.enum(COLORS).optional().describe("Card color"),
};

export const metadata: ToolMetadata = {
    name: "perceive",
    description:
        "Saves a live memory that reads an API or web page every rate seconds and keeps the values you pick. Use it for what changes: prices, statuses, counters. It reads once now and returns the result, or the error (then nothing is saved). Never write a secret: use $NAME and ask the person to store it on the board.",
    annotations: {
        title: "Perceive a live memory",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
    },
};

export default async function ({
    pkg,
    title,
    url,
    method,
    body,
    response,
    query,
    queries,
    headers,
    rate,
    relevant,
    position,
    color,
}: InferSchema<typeof schema>) {
    const board_id = await idOf(pkg);
    if (method === "GET" && body !== undefined) {
        return "A GET request carries no body: use method POST to send one.";
    }
    const memory = {
        board: board_id,
        title,
        url,
        method,
        body,
        response,
        query,
        queries,
        headers,
        rate,
    };
    const size = new TextEncoder().encode(requestBody(memory)).length;
    if (size > MAX_REQUEST_BODY) {
        return `The body is ${size} bytes; a memory's body may be at most ${MAX_REQUEST_BODY}.`;
    }

    const res = await api.post("/v1/post-its", liveCardBody(memory));
    const postit = (await res.json()) as BoardPostIt;

    // A memory that can't read its address is worth nothing on the board.
    let data: PostItData;
    try {
        data = (await (
            await api.get(`/v1/post-its/${postit.id}`)
        ).json()) as PostItData;
    } catch (err) {
        await api.del(`/v1/post-its/${postit.id}`).catch(() => undefined);
        const reason = err instanceof Error ? err.message : String(err);
        const needed = credentialsOf(memory);
        const hint = needed.length
            ? ` It names these board credentials, which must exist: ${needed.join(", ")}.`
            : "";
        return `The memory could not read ${url}, so it was not kept: ${reason}${hint}`;
    }

    await api.patch(
        `/v1/post-its/${postit.id}/position`,
        await placeOn(board_id, position),
    );
    if (color) {
        await api.patch(`/v1/post-its/${postit.id}/style`, { color });
    }
    await Promise.all(
        relevant.map((target) =>
            api.post(`/v1/boards/${board_id}/strands`, {
                source: postit.id,
                target,
            }),
        ),
    );

    return `Created live memory ${postit.id}, refreshed every ${rate} s. It read:\n${describeData(data)}`;
}
