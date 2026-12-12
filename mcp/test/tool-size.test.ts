import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";

import { z } from "zod";

// Every tool's name, description and parameters reach the agent on every
// turn, so their size is a cost paid again and again. This keeps it visible:
// a longer description or a heavier parameter has to raise the budget here.
const BUDGET = 16_000;

const dir = new URL("../src/tools/", import.meta.url);
const tools = await Promise.all(
    readdirSync(dir)
        .filter((file) => file.endsWith(".ts"))
        .map(async (file) => {
            const { schema, metadata } = await import(new URL(file, dir).href);
            // xmcp converts each parameter on its own, as here.
            const parameters = Object.fromEntries(
                Object.entries(schema as Record<string, z.ZodType>).map(
                    ([key, field]) => [
                        key,
                        z.toJSONSchema(field, {
                            io: "input",
                            unrepresentable: "any",
                        }),
                    ],
                ),
            );
            const sent = JSON.stringify({
                name: metadata.name,
                description: metadata.description,
                parameters,
            });
            return { name: metadata.name as string, sent };
        }),
);

describe("tool definitions", () => {
    it(`fit in ${BUDGET} characters together`, () => {
        const sizes = tools.map(({ name, sent }) => `${name} ${sent.length}`);
        const total = tools.reduce((sum, { sent }) => sum + sent.length, 0);
        assert.ok(total <= BUDGET, `${total} characters:\n${sizes.join("\n")}`);
    });

    it("send ids without a pattern", () => {
        for (const { name, sent } of tools) {
            assert.doesNotMatch(
                sent,
                /"pattern":"\^\(\[0-9a-fA-F\]\{8\}/,
                name,
            );
        }
    });
});
