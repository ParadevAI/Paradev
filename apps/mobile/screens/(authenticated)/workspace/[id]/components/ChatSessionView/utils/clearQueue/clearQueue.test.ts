import { describe, expect, it } from "bun:test";
import { clearQueue } from "./clearQueue";

describe("clearQueue", () => {
	it("removes every item and ignores one that already left the queue", async () => {
		const removed: string[] = [];
		await clearQueue(["a", "b"], async (id) => {
			removed.push(id);
			if (id === "b") throw new Error("Prompt b is not queued");
		});
		expect(removed).toEqual(["a", "b"]);
	});

	it("reports a real failure after trying the rest", async () => {
		const removed: string[] = [];
		const cleared = clearQueue(["a", "b"], async (id) => {
			if (id === "a") throw new Error("host offline");
			removed.push(id);
		});
		await expect(cleared).rejects.toThrow("host offline");
		expect(removed).toEqual(["b"]);
	});
});
