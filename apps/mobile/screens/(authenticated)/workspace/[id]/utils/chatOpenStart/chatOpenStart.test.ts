import { expect, test } from "bun:test";
import { noteChatOpen, takeChatOpen } from "./chatOpenStart";

test("a noted press starts the next open of its workspace, once", () => {
	noteChatOpen("w1", 1000);
	expect(takeChatOpen("w2")).toBeNull();
	expect(takeChatOpen("w1")).toBe(1000);
	expect(takeChatOpen("w1")).toBeNull();
});
