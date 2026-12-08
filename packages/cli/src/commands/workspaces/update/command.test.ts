import { afterEach, describe, expect, test } from "bun:test";
import { withLocalHostService } from "../../../lib/host/test-helpers";
import updateCommand from "./command";

const WORKSPACE_ID = "b502bf30-8693-4815-be65-795035e0ce5f";

let sent: Record<string, unknown> | undefined;
let hostStoresRunStatus = true;

withLocalHostService("org-1", {
	"workspace.update": (input) => {
		sent = input;
		const row = { id: WORKSPACE_ID, name: "feature", tags: [] };
		return hostStoresRunStatus
			? {
					...row,
					statusStartedAt: input.statusStartedAt ?? null,
					statusCheckedAt: input.statusCheckedAt ?? null,
					statusDueAt: input.statusDueAt ?? null,
				}
			: row;
	},
});

afterEach(() => {
	sent = undefined;
	hostStoresRunStatus = true;
});

function invoke(options: Record<string, unknown>) {
	return updateCommand.run({
		ctx: {
			api: {},
			config: { organizationId: "org-1" },
			bearer: "bearer",
		} as never,
		args: { id: WORKSPACE_ID } as never,
		options: { local: true, ...options } as never,
		signal: new AbortController().signal,
	});
}

describe("workspaces update run status", () => {
	test("each --status-* flag sends only its own field, as epoch ms", async () => {
		await invoke({ statusDue: "2026-12-08T14:10:00Z" });
		expect(sent).toEqual({
			id: WORKSPACE_ID,
			statusDueAt: Date.parse("2026-12-08T14:10:00Z"),
		});
	});

	test("`now` stamps the current time", async () => {
		const before = Date.now();
		await invoke({ statusStarted: "now", statusChecked: "now" });
		expect(sent?.statusStartedAt).toBeGreaterThanOrEqual(before);
		expect(sent?.statusCheckedAt).toBeGreaterThanOrEqual(before);
		expect(sent).not.toHaveProperty("statusDueAt");
	});

	test("--clear-status clears every field", async () => {
		await invoke({ clearStatus: true });
		expect(sent).toEqual({
			id: WORKSPACE_ID,
			statusStartedAt: null,
			statusCheckedAt: null,
			statusDueAt: null,
		});
	});

	test("rejects a time it cannot read", async () => {
		await expect(invoke({ statusDue: "soon" })).rejects.toThrow(
			/Invalid --status-due/,
		);
		expect(sent).toBeUndefined();
	});

	test("rejects --clear-status with a --status-* flag", async () => {
		await expect(
			invoke({ clearStatus: true, statusChecked: "now" }),
		).rejects.toThrow(/Cannot combine/);
	});

	test("rejects a cloud workspace", async () => {
		await expect(
			invoke({ local: undefined, host: "cloud", statusChecked: "now" }),
		).rejects.toThrow(/workspaces on a host only/);
	});

	test("fails on a host too old to store a run status", async () => {
		hostStoresRunStatus = false;
		await expect(invoke({ statusChecked: "now" })).rejects.toThrow(
			/too old to store a run status/,
		);
	});
});
