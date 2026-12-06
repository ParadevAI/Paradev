import { expect, test } from "bun:test";
import { committedDespiteError } from "./committedDespiteError";

test("a failed create fails unless the list refetched after it has the workspace", () => {
	const error = new Error("Could not record cloud workspace");
	const row = { id: "ws-1" };
	expect(committedDespiteError([row], "ws-1", error)).toBe(row);
	expect(() => committedDespiteError([row], "ws-2", error)).toThrow(error);
	expect(() => committedDespiteError(undefined, "ws-1", error)).toThrow(error);
});
