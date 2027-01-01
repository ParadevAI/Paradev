import { expect, test } from "bun:test";
import { noteChatOpen, takeChatOpen } from "./chatOpenStart";

test("a noted press starts the next open of its workspace, once", () => {
	const before = performance.now();
	noteChatOpen("w1", 1000);
	expect(takeChatOpen("w2")).toBeNull();
	const start = takeChatOpen("w1");
	expect(start?.at).toBe(1000);
	expect(start?.mark).toBeGreaterThanOrEqual(before);
	expect(start?.mark).toBeLessThanOrEqual(performance.now());
	expect(takeChatOpen("w1")).toBeNull();
});
