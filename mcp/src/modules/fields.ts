import { z } from "zod";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A UUID parameter. It is checked here instead of declared as a pattern,
// which the agent would receive with every field on every turn.
export const id = (description: string) =>
    z
        .string()
        .refine((value) => UUID.test(value), "A UUID")
        .describe(description);

export const isId = (value: string) => UUID.test(value);
