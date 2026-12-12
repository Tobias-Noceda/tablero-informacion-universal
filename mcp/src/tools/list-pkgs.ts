import type { Board, Org } from "../types/api";

import type { ToolMetadata } from "xmcp";

import * as api from "../modules/api";

export const schema = {};

export const metadata: ToolMetadata = {
    name: "list_pkgs",
    description:
        "Lists the personal knowledge graphs (PKG) you can read and write, as `id - organization - name`: boards where you keep what you learn, so you remember it across sessions. Every memory tool takes a PKG by name, so this is rarely needed. A PKG is only where memories are kept, never the answer to a question: to answer from memory, use recall.",
    annotations: {
        title: "Retrieve all the personal knowledge graphs you have access to",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
    },
};

export default async function () {
    const [b_res, o_res] = await Promise.all([
        api.get("/v1/boards"),
        api.get("/v1/orgs"),
    ]);
    const boards = (await b_res.json()) as Board[];
    const orgs = new Map(
        ((await o_res.json()) as Org[]).map(({ id, name }) => [id, name]),
    );

    // A board of an org the caller is not in counts as personal.
    const pkgs = boards.map(
        ({ id, org, name }) =>
            `${id} - ${(org && orgs.get(org)) || "Personal"} - ${name}`,
    );
    return pkgs.join("\n");
}
