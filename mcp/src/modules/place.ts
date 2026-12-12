import type { Board } from "../types/api";

import * as api from "./api";

// A grid wide enough for a card with a long title, so a new memory never
// lands on top of another.
const COLUMN = 360;
const ROW = 160;
const COLUMNS = 4;

type Point = { x: number; y: number };

// The first cell of the grid that no card overlaps.
export function freeSpot(taken: Point[]): Point {
    for (let cell = 0; ; cell++) {
        const spot = {
            x: (cell % COLUMNS) * COLUMN,
            y: Math.floor(cell / COLUMNS) * ROW,
        };
        const free = taken.every(
            ({ x, y }) =>
                Math.abs(x - spot.x) >= COLUMN - 20 ||
                Math.abs(y - spot.y) >= ROW - 20,
        );
        if (free) return spot;
    }
}

// Where a new memory goes: where the agent said, or the first free cell.
export async function placeOn(board: string, position?: Point) {
    if (position) return position;
    const res = await api.get(`/v1/boards/${board}`);
    const { postits } = (await res.json()) as Board;
    return freeSpot(postits.map((p) => p.position));
}
