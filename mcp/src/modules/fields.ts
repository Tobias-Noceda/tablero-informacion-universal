import { z } from "zod";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A UUID parameter. It is checked here instead of declared as a pattern,
// which the agent would receive with every field on every turn.
export const id = (description: string) =>
    z
        .string()
        .refine((value) => UUID.test(value), "A UUID")
        .describe(description);

// The colours a strand may have (StrandColor in the backend).
export const STRAND_COLORS = [
    "gray",
    "red",
    "orange",
    "yellow",
    "green",
    "blue",
    "purple",
    "pink",
] as const;

// The colours a card may have (CardColor in the backend).
export const COLORS = ["white", ...STRAND_COLORS] as const;

export const isId = (value: string) => UUID.test(value);
