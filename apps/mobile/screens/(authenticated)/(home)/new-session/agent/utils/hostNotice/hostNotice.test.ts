import { expect, test } from "bun:test";
import { hostNotice } from "./hostNotice";

test("the picker only calls a host offline once presence has answered", () => {
	expect(hostNotice("studio", "pending")).toBeNull();
	expect(hostNotice("studio", "unknown")?.message).toBe("Can’t check studio");
	expect(hostNotice("studio", "offline")?.message).toBe("studio is offline");
});
