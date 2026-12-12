import type { ToolMetadata, InferSchema } from "xmcp";

import * as api from "../modules/api";
import { describeCardType, type CardType } from "../modules/card-types";

import { z } from "zod";

import { id } from "../modules/fields";

export const schema = {
    board_id: id(
        "A board (PKG): lists the card types usable on it (the person's own, the board's and its organization's). Leave it out for the person's own",
    ).optional(),
};

export const metadata: ToolMetadata = {
    name: "list_card_types",
    description:
        "Lists the card types of the person or of a board, as `key - name - where - what it asks - what it shows`. Check it before creating one.",
    annotations: {
        title: "List card types",
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
    },
};

export default async function ({ board_id }: InferSchema<typeof schema>) {
    const path = board_id
        ? `/v1/boards/${board_id}/postit-templates/usable`
        : "/v1/users/me/postit-templates";
    const types = ((await (await api.get(path as `/${string}`)).json()) ??
        []) as CardType[];
    if (types.length === 0) return "No card types yet.";
    return types.map(describeCardType).join("\n");
}
