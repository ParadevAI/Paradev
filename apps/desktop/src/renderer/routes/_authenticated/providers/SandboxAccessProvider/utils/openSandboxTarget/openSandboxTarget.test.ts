import { expect, test } from "bun:test";
import { openSandboxTarget } from "./openSandboxTarget";

const URL = "https://ws-1-4879.gate.example";

function targetFor(status: string, ticketHeld = false) {
	return openSandboxTarget({
		row: { id: "ws-1", status },
		url: URL,
		organizationId: "org-1",
		ticketHeld,
	});
}

test("an open awake or asleep row is addressed before its ticket, a row being made only with its create's ticket", () => {
	expect(targetFor("asleep")).toEqual({
		workspaceId: "ws-1",
		organizationId: "org-1",
		url: URL,
		desktopUrl: null,
		provisioning: false,
	});
	expect(targetFor("awake")?.url).toBe(URL);
	expect(targetFor("provisioning")).toBeNull();
	expect(targetFor("provisioning", true)?.provisioning).toBe(true);
	expect(targetFor("failed", true)).toBeNull();
});
