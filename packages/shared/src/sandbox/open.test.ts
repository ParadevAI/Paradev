import { expect, test } from "bun:test";
import { openSandboxTarget, sandboxHostUrl } from "./open";

const URL = "https://ws-1-4879.gate.example";

function targetFor(status: string, ticketHeld: boolean) {
	return openSandboxTarget({
		row: { id: "ws-1", status },
		url: URL,
		organizationId: "org-1",
		ticketHeld,
	});
}

test("the open row is addressed only once its requests wait for a ticket and only while it is being made, awake or asleep", () => {
	expect(targetFor("asleep", true)).toEqual({
		workspaceId: "ws-1",
		organizationId: "org-1",
		url: URL,
		provisioning: false,
	});
	expect(targetFor("awake", true)?.url).toBe(URL);
	expect(targetFor("provisioning", true)?.provisioning).toBe(true);
	expect(targetFor("asleep", false)).toBeNull();
	expect(targetFor("provisioning", false)).toBeNull();
	expect(targetFor("failed", true)).toBeNull();
});

test("a workspace's host-service URL is on the gate origin", () => {
	expect(sandboxHostUrl("https://*.gate.example", "ws-1")).toBe(URL);
});
