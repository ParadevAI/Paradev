import { expect, test } from "bun:test";
import { openSandboxTarget } from "./openSandboxTarget";

const URL = "https://ws-1-4879.gate.example";

function targetFor(status: string, ticketHeld: boolean) {
	return openSandboxTarget({
		row: { id: "ws-1", status },
		url: URL,
		organizationId: "org-1",
		ticketHeld,
	});
}

test("the open row is addressed, display included, only once its requests wait for a ticket and only while it is being made, awake or asleep", () => {
	expect(targetFor("asleep", true)).toEqual({
		workspaceId: "ws-1",
		organizationId: "org-1",
		url: URL,
		desktopUrl: URL,
		provisioning: false,
	});
	expect(targetFor("awake", true)?.url).toBe(URL);
	expect(targetFor("provisioning", true)?.provisioning).toBe(true);
	expect(targetFor("asleep", false)).toBeNull();
	expect(targetFor("provisioning", false)).toBeNull();
	expect(targetFor("failed", true)).toBeNull();
});
