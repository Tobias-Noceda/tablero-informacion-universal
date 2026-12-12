import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { CARD_TYPE_TOOLS, trimListing } from "../src/modules/listing.ts";

const schema = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
        board_id: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "string",
        },
        position: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: { x: { type: "number" } },
        },
    },
};
const listing = {
    tools: ["recall", "consolidate", ...CARD_TYPE_TOOLS].map((name) => ({
        name,
        inputSchema: schema,
    })),
};

describe("trimListing", () => {
    it("keeps every tool unless the memory profile is asked for", () => {
        assert.equal(trimListing(listing).tools.length, 6);
        assert.equal(trimListing(listing, "all").tools.length, 6);
        assert.deepEqual(
            trimListing(listing, " Memory ").tools.map((t) => t.name),
            ["recall", "consolidate"],
        );
    });

    it("drops the $schema of each parameter and keeps the top one", () => {
        const [tool] = trimListing(listing).tools;
        const sent = JSON.stringify(tool.inputSchema);
        assert.equal(sent.match(/\$schema/g)?.length, 1);
        assert.deepEqual(
            (tool.inputSchema as typeof schema).properties.position.properties,
            {
                x: { type: "number" },
            },
        );
    });
});
