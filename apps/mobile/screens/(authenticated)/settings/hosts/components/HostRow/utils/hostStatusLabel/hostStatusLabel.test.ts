import { expect, test } from "bun:test";
import { hostStatusLabel } from "./hostStatusLabel";

test("a host is only labelled offline once presence has answered", () => {
	expect(hostStatusLabel(false, "pending").message).toBe("Checking…");
	expect(hostStatusLabel(false, "unavailable").message).toBe("Can’t check");
	expect(hostStatusLabel(false, "ready").message).toBe("Offline");
});
