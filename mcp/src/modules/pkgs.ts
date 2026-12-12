import type { Board } from "../types/api";

import * as api from "./api";
import { isId } from "./fields";

// Lowercase and without accents, so "Faro", "faro" and "FARO" are one name.
export const plain = (text: string) =>
    text
        .normalize("NFD")
        .replace(/\p{Mn}/gu, "")
        .toLowerCase();

// A PKG by id or by name, so the agent need not list them first. With
// `create`, a name nobody has becomes a new PKG; otherwise the answer says
// which PKGs there are.
export async function pkgFor(
    pkg: string,
    create = false,
): Promise<Board | string> {
    if (isId(pkg)) {
        const res = await api.get(`/v1/boards/${pkg}`);
        return (await res.json()) as Board;
    }
    const res = await api.get("/v1/boards");
    const boards = (await res.json()) as Board[];
    const found = boards.find((b) => plain(b.name) === plain(pkg));
    if (found) {
        const full = await api.get(`/v1/boards/${found.id}`);
        return (await full.json()) as Board;
    }
    if (create) {
        const posted = await api.post("/v1/boards", { name: pkg });
        const made = (await posted.json()) as Board;
        return { ...made, postits: made.postits ?? [], strands: made.strands ?? [] };
    }
    const names = boards.map((b) => b.name).join(", ") || "none";
    return `There is no PKG called "${pkg}". Yours: ${names}.`;
}

// The id of a PKG named by id or by name, for tools that need no more.
export async function idOf(pkg: string): Promise<string> {
    if (isId(pkg)) return pkg;
    const board = await pkgFor(pkg);
    if (typeof board === "string") throw new Error(board);
    return board.id;
}

export const PKG = "The PKG's name or id";
