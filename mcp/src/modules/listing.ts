// The card type tools, which an agent that only keeps memories never uses.
export const CARD_TYPE_TOOLS = new Set([
    "create_card_type",
    "list_card_types",
    "delete_card_type",
    "try_request",
]);

type Tool = { name: string; inputSchema?: unknown; [key: string]: unknown };

// Removes the `$schema` every parameter carries below the top level: xmcp
// converts each parameter on its own, so the same URL repeats once per field.
function withoutNestedSchemaUrl(value: unknown, depth = 0): unknown {
    if (Array.isArray(value)) {
        return value.map((item) => withoutNestedSchemaUrl(item, depth + 1));
    }
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(
        Object.entries(value)
            .filter(([key]) => !(key === "$schema" && depth > 0))
            .map(([key, item]) => [
                key,
                withoutNestedSchemaUrl(item, depth + 1),
            ]),
    );
}

// The listing an agent receives. `profile` comes from the X-MCP-Tools header:
// "memory" leaves out the card type tools; anything else lists them all.
// A tool left out is only not advertised: calling it still works.
export function trimListing(result: { tools: Tool[] }, profile?: string) {
    const tools =
        profile?.trim().toLowerCase() === "memory"
            ? result.tools.filter((tool) => !CARD_TYPE_TOOLS.has(tool.name))
            : result.tools;
    return {
        ...result,
        tools: tools.map((tool) => ({
            ...tool,
            inputSchema: withoutNestedSchemaUrl(tool.inputSchema),
        })),
    };
}
