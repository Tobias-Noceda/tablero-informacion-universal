import { apiKeyAuthMiddleware, type McpMiddleware } from "xmcp";

import { trimListing } from "./modules/listing";

export default [
    apiKeyAuthMiddleware({
        headerName: "Authorization",
        async validateApiKey(key) {
            const [schema, token] = key.split(" ", 2);
            return schema.toLowerCase() === "bearer" && !!token;
        },
    }),
];

// Every tool definition reaches the agent on every turn, so the listing is
// trimmed on its way out (see modules/listing.ts).
export const mcp: McpMiddleware = async (ctx, next) => {
    const result = await next();
    if (ctx.method !== "tools/list") return result;
    const profile = ctx.http?.headers["x-mcp-tools"];
    return trimListing(
        result as Parameters<typeof trimListing>[0],
        typeof profile === "string" ? profile : undefined,
    ) as typeof result;
};
